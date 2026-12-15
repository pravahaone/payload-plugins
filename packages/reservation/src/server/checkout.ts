import type Stripe from 'stripe'

import {
  APIError,
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
  type TypedLocale,
} from 'payload'

import {
  formatMessage,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'
import {
  applyRefundsAndDisputes,
  recordIncomingPayments,
} from '@pravahaone/payload-payment'
import {
  adoptStripeCustomer,
  ensureStripeCustomer,
  stripeConfigured,
  stripeOf,
  stripePaidWith,
  stripeSiteMark,
  type StripeWebhookHandlers,
} from '@pravahaone/payload-payment/stripe'
import { idOf } from '@pravahaone/shared'
import { lockRow, refuse, withTransaction } from '@pravahaone/shared/payload'

import { sendRegistrationEmail } from '../email/registration'
import { sendStayEmail } from '../email/stay'
import {
  RESERVATIONS_PATH,
  REGISTRATIONS_PATH,
  ticketLinkPath,
} from '../lib/routes'
import { reservationMessages, type ReservationMessages } from '../messages'
import { currencyOf } from '../options'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Reservation, Registration, User } from '../types'
import { bookingRevenueMetadata } from './booking-location'
import { withPaymentEntry } from './ledger'
import { skippingHooksOf } from './skip-hooks'
import { computeTicketCode, ticketLinkKey } from './ticket-code'

/** A collection whose rows are bookings: a stay's or a registration's. */
export type BookingCollection =
  | typeof RESERVATIONS_SLUG
  | typeof REGISTRATIONS_SLUG

/** A booking of either kind. */
export type Booking = Reservation | Registration

const isBookingCollection = (value: unknown): value is BookingCollection =>
  value === RESERVATIONS_SLUG || value === REGISTRATIONS_SLUG

/** A booking's account page, where Checkout returns the guest. */
const accountPath = (
  payload: Payload,
  collection: BookingCollection,
  locale: string,
) =>
  `${payload.config.serverURL}/${locale}${collection === REGISTRATIONS_SLUG ? REGISTRATIONS_PATH : RESERVATIONS_PATH}`

/** A URL with one more query pair, whether or not it has a query already. */
const withQuery = (url: string, pair: string) =>
  `${url}${url.includes('?') ? '&' : '?'}${pair}`

/** A visitor's registration's ticket, with the key its mail carries. */
const visitorTicketUrl = (
  payload: Payload,
  id: number | string,
  locale: string,
) => {
  const code = computeTicketCode(payload.secret, id)
  return `${payload.config.serverURL}${ticketLinkPath(locale, code, ticketLinkKey(payload.secret, code))}`
}

/** A visitor's address on their booking; a stay is paid by its account. */
const visitorAddressOf = (
  booking: { guest?: null | { email?: null | string } },
  collection: BookingCollection,
): string => {
  const address = booking.guest?.email
  if (collection !== REGISTRATIONS_SLUG || !address) {
    // server-string: no page opens a payment for a booking with no account and no address
    throw new APIError('This booking has no one to pay it.', 400)
  }
  return address
}

/** How long a registration's seat is held for payment before the session expires. */
const REGISTRATION_CHECKOUT_MINUTES = 30

/**
 * A Stripe-hosted Checkout session for what a booking owes: the guest's instrument meets only Stripe's page
 * and the webhook records the result. What a guest may pay with is the
 * site's Stripe Dashboard settings, offered by Stripe for the
 * session's currency and amount, and the guest may keep it for next
 * time. The session is on the account's Stripe customer, or a visitor's
 * address as Stripe's guest, and names the booking in its metadata, which is how the webhook finds it; its id is
 * stored on the booking so a second call returns to the same session
 * while it is open and asks what is owed now. A stored session the guest
 * has paid, whose payment the booking does not hold yet, refuses a new one
 * (`paidAndUnrecorded`). A registration's session expires after
 * `REGISTRATION_CHECKOUT_MINUTES`, and the expiry frees the seat.
 */
export const createBookingCheckout = async ({
  booking,
  collection,
  giftForValue,
  locale,
  req,
  title,
  user,
}: {
  booking: Pick<Reservation | Registration, 'id' | 'payment'> & {
    event?: unknown
    guest?: null | { email?: null | string }
    resource?: unknown
  }
  collection: BookingCollection
  /**
   * What the booking is estimated to be worth, for the receipt of a gift
   * paid with it (a stay's, from its stay type's value of a night).
   */
  giftForValue?: null | number
  locale: string
  req: PayloadRequest
  title: string
  /**
   * The member paying; `null` for a visitor's registration, paid from its
   * ticket's link.
   */
  user: null | User
}): Promise<string> => {
  if (!stripeConfigured(req.payload)) {
    throw refuse(
      503,
      'reservation.refusals.notSetUp',
      'Online payment is not configured.',
    )
  }
  const payment = booking.payment
  // What is owed, not what was agreed: a registration that grew after it
  // paid pays the difference.
  const amount = (payment?.amountAgreed ?? 0) - (payment?.amountPaid ?? 0)
  if (payment?.status === 'processing') {
    throw refuse(
      409,
      'reservation.refusals.paymentProcessing',
      'A payment for this booking is still being processed.',
    )
  }
  if (amount <= 0 || payment?.status !== 'due') {
    throw refuse(
      400,
      'reservation.refusals.nothingToPay',
      'There is nothing to pay for this booking.',
    )
  }
  if (payment.settlement !== 'now') {
    throw refuse(
      400,
      'reservation.refusals.notPaidOnline',
      'This booking is not paid online.',
    )
  }

  const stripe = stripeOf(req.payload)
  // A gift beside the price (`payment.gift`) rides on the first payment
  // made here, as its own line.
  const gift =
    !payment.giftGiven && (payment.gift ?? 0) > 0 ? (payment.gift ?? 0) : 0
  // An open page asking what is owed now is returned to; one priced before
  // the booking changed is closed once its replacement is stored, so its
  // expiry is never read as this booking's.
  // Two clicks on "Pay" at once take turns here, so the second finds the
  // page the first opened rather than opening another.
  const opened = await withTransaction(req, async () => {
    await lockRow(req, { collection, id: booking.id })
    const { payment: stored } = (await req.payload.findByID({
      collection,
      depth: 0,
      id: booking.id,
      overrideAccess: true,
      req,
      select: { payment: { checkoutId: true } },
    })) as { payment?: null | { checkoutId?: null | string } }
    const checkoutId = stored?.checkoutId
    let stale: null | string = null
    if (checkoutId) {
      const open = await retrievePage(stripe, checkoutId)
      // Paid there, and not yet on the ledger the amount above was read
      // from: what is owed is not known until Stripe's event records it.
      if (paidAndUnrecorded(open, payment, currencyOf(payment, req.payload))) {
        throw refuse(
          409,
          'reservation.refusals.paymentProcessing',
          'A payment for this booking is still being processed.',
        )
      }
      if (open?.status === 'open' && open.url) {
        if (open.amount_total === amount + gift) {
          return { stale: null, url: open.url }
        }
        stale = open.id
      }
    }

    // A member pays as the account's one Stripe customer and may keep the
    // method for next time; a visitor is Stripe's guest, at the booking's
    // address, and comes back to the ticket its link opens.
    const payer = user
      ? {
          client_reference_id: user.publicId ?? undefined,
          customer: await ensureStripeCustomer({
            payload: req.payload,
            req,
            user,
          }),
          saved_payment_method_options: {
            payment_method_save: 'enabled' as const,
          },
        }
      : { customer_email: visitorAddressOf(booking, collection) }
    const returnTo = user
      ? accountPath(req.payload, collection, locale)
      : visitorTicketUrl(req.payload, booking.id, locale)
    // Whose revenue this is, for the back office's split: on the
    // session, and on the payment itself, which is what the processor's
    // balance and payout reports show. The gift's metadata says how much of
    // the charge it is and what it came with, which is what the donation
    // module reads to record it, and what the ledger below leaves out. The
    // site's mark tells its pages from those of a site sharing the account.
    const bookingMetadata = {
      bookingCollection: collection,
      bookingId: String(booking.id),
      ...(await bookingRevenueMetadata({
        booking,
        collection,
        payload: req.payload,
        req,
      })),
      ...(gift > 0 ? { giftAmount: String(gift), giftFor: title } : {}),
      ...(gift > 0 && giftForValue
        ? { giftForValue: String(giftForValue) }
        : {}),
      ...stripeSiteMark(req.payload).metadata,
    }
    // The page's line in the guest's language: the event's title as it reads
    // in theirs, Payload's fallback giving the words of the language theirs
    // falls back to where it has none, or the word for a stay. Read apart
    // from the caller's read, which is the default language's because an
    // event's publication is kept per language.
    const eventId =
      collection === REGISTRATIONS_SLUG ? idOf(booking.event) : undefined
    const read =
      eventId === undefined
        ? null
        : await req.payload
            .findByID({
              collection: EVENTS_SLUG,
              id: eventId,
              depth: 0,
              locale: locale as TypedLocale,
              overrideAccess: true,
              select: { title: true },
            })
            .catch(() => null)
    const line =
      typeof read?.title === 'string' && read.title
        ? read.title
        : eventId === undefined
          ? ((await reservationMessages(locale)) as ReservationMessages)
              .reservation.ticket.stay
          : title
    const session = await stripe.checkout.sessions.create({
      cancel_url: withQuery(returnTo, 'checkout=cancelled'),
      ...payer,
      ...(collection === REGISTRATIONS_SLUG
        ? {
            // Stripe's least is thirty minutes after it creates the session,
            // by its own clock; the margin covers the request's way there.
            expires_at:
              Math.floor(Date.now() / 1000) +
              REGISTRATION_CHECKOUT_MINUTES * 60 +
              60,
          }
        : {}),
      line_items: [
        {
          price_data: {
            currency: currencyOf(payment, req.payload),
            product_data: { name: line },
            unit_amount: amount,
          },
          quantity: 1,
        },
        ...(gift > 0
          ? [
              {
                price_data: {
                  currency: currencyOf(payment, req.payload),
                  product_data: {
                    name: await giftLine(req.payload, locale),
                  },
                  unit_amount: gift,
                },
                quantity: 1,
              },
            ]
          : []),
      ],
      metadata: bookingMetadata,
      mode: 'payment',
      payment_intent_data: { metadata: bookingMetadata },
      success_url: withQuery(returnTo, 'checkout=paid'),
    })
    if (!session.url) {
      throw refuse(
        502,
        'reservation.refusals.paymentPageFailed',
        'Stripe did not return a payment page.',
      )
    }

    await req.payload.update({
      collection,
      id: booking.id,
      context: { skipLinkedStay: true, ...skippingHooksOf(collection) },
      data: { payment: { checkoutId: session.id, processor: 'stripe' } },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
    return { stale, url: session.url }
  })
  // Expired once its replacement is committed, so the booking never names
  // an expired session.
  if (opened.stale) {
    await stripe.checkout.sessions.expire(opened.stale).catch(() => undefined)
  }
  return opened.url
}

/** The gift's line on the Stripe page, in the guest's language. */
const giftLine = async (payload: Payload, locale: string): Promise<string> => {
  const { site } = await siteEmailContext(payload, locale)
  const strings = ((await reservationMessages(locale)) as ReservationMessages)
    .reservation.money.gift
  return formatMessage(locale, strings.line, { site: site.name })
}

/**
 * Of a paid session's total, the gift the checkout put beside the price:
 * a whole amount below the total, or nothing.
 */
const giftOf = (session: Stripe.Checkout.Session): number => {
  const gift = Number(session.metadata?.giftAmount)
  return Number.isInteger(gift) &&
    gift > 0 &&
    gift < (session.amount_total ?? 0)
    ? gift
    : 0
}

/**
 * The booking a Checkout session names, when it names one of ours: never
 * one another site sharing the Stripe account made, whose booking of the
 * same id is not this site's.
 */
const bookingOf = (session: Stripe.Checkout.Session, req: PayloadRequest) => {
  if (stripeSiteMark(req.payload).madeElsewhere(session.metadata)) return null
  const collection = session.metadata?.bookingCollection
  const id = session.metadata?.bookingId
  return isBookingCollection(collection) && id ? { collection, id } : null
}

/** The intent a Checkout session paid, or is paying, with. */
const intentOf = (session: Stripe.Checkout.Session): null | string =>
  typeof session.payment_intent === 'string'
    ? session.payment_intent
    : (session.payment_intent?.id ?? null)

/** A booking's payment as stored, the parts the webhooks read. */
type StoredPayment = {
  entries?: { reference?: null | string }[] | null
  status?: null | string
  paymentId?: null | string
  processingPaymentId?: null | string
}

/**
 * Write a booking's payment group from what it holds now: read under its
 * row lock, inside a transaction. The ledger is written back whole, so a
 * desk or the inbox recording money on the same booking at that moment
 * waits, rather than one entry being lost. A booking deleted since its
 * page opened is `null`. A throw rolls back, and Stripe delivers the event
 * again.
 */
const onLockedBooking = (
  req: PayloadRequest,
  booking: { collection: BookingCollection; id: string },
  write: (doc: Booking | null) => Promise<void>,
): Promise<void> =>
  withTransaction(req, async () => {
    const found = await lockRow(req, booking).then(
      () => true,
      (error: unknown) => {
        if ((error as { status?: number }).status === 404) return false
        throw error
      },
    )
    await write(
      found
        ? ((await req.payload.findByID({
            collection: booking.collection,
            id: booking.id,
            depth: 0,
            overrideAccess: true,
            req,
          })) as Booking)
        : null,
    )
  })

/** Whether the booking's ledger already holds the intent. */
const recorded = (
  payment: null | StoredPayment | undefined,
  paymentIntentId: string,
): boolean =>
  payment?.paymentId === paymentIntentId ||
  Boolean(
    payment?.entries?.some((entry) => entry.reference === paymentIntentId),
  )

/** A stored Checkout session with its intent, or `null` when Stripe cannot say. */
const retrievePage = (
  stripe: Stripe,
  id: string,
): Promise<null | Stripe.Checkout.Session> =>
  stripe.checkout.sessions
    .retrieve(id, { expand: ['payment_intent'] })
    .catch(() => null)

/**
 * Whether a Checkout session took a payment that the booking's ledger, as
 * read, does not hold: complete, and paid or with a debit still clearing,
 * because Stripe's event has not arrived or has not been recorded. A debit
 * that came back counts as nothing taken. So does a session with no intent,
 * or one paid in another currency than the booking's, since the webhook
 * records neither on the booking.
 */
const paidAndUnrecorded = (
  page: null | Stripe.Checkout.Session,
  payment: null | StoredPayment | undefined,
  currency: string,
): boolean => {
  const intentId = page?.status === 'complete' ? intentOf(page) : null
  if (!page || !intentId || recorded(payment, intentId)) return false
  if (page.currency && page.currency.toLowerCase() !== currency.toLowerCase()) {
    return false
  }
  const intent =
    typeof page.payment_intent === 'object' ? page.payment_intent : null
  return (
    page.payment_status === 'paid' ||
    intent?.status === 'processing' ||
    intent?.status === 'succeeded'
  )
}

/**
 * Whether the booking's stored Checkout session took a payment its
 * ledger, as read, does not hold yet. Nothing when Stripe is not set up or
 * cannot be reached, as a page that cannot be read is no proof of payment.
 */
export const storedPagePaidAndUnrecorded = async (
  req: PayloadRequest,
  payment:
    | null
    | undefined
    | (StoredPayment & {
        checkoutId?: null | string
        currency?: null | string
      }),
): Promise<boolean> => {
  const checkoutId = payment?.checkoutId
  if (!checkoutId || !stripeConfigured(req.payload)) return false
  return paidAndUnrecorded(
    await retrievePage(stripeOf(req.payload), checkoutId),
    payment,
    currencyOf(payment, req.payload),
  )
}

/**
 * A paid session's payment, on the booking's ledger: what Stripe took
 * toward the booking, up to what it still owes (the gift beside it is the
 * donation module's to record, and anything over is raised in the
 * payments inbox), what it was paid with, read from the charge, and the
 * intent as the reference. Idempotent by the reference: Stripe may deliver the
 * event twice, and a method that settles later reports the same session
 * on `checkout.session.completed` and again when it clears. Recording
 * clears the mark of a payment in flight, since this is it. A refund or
 * dispute Stripe reported before the payment was recorded is applied in
 * the same write, on every delivery (`applyRefundsAndDisputes`).
 */
const recordPaidSession = async (
  session: Stripe.Checkout.Session,
  booking: { collection: BookingCollection; id: string },
  req: PayloadRequest,
  stripe: Stripe,
): Promise<void> => {
  if (session.payment_status !== 'paid') return
  const paymentIntentId = intentOf(session)
  if (!paymentIntentId) return
  const seen = (await req.payload.findByID({
    collection: booking.collection,
    disableErrors: true,
    id: booking.id,
    depth: 0,
    overrideAccess: true,
    req,
  })) as null | Reservation | Registration
  // Asked of Stripe before the lock is taken, so no booking waits on it.
  const paid = recorded(seen?.payment as StoredPayment, paymentIntentId)
    ? null
    : await stripePaidWith(stripe, paymentIntentId)
  const gift = giftOf(session)
  const recordOn = async (
    doc: Booking | null,
    paid: Awaited<ReturnType<typeof stripePaidWith>>,
  ): Promise<void> => {
    // The booking takes what it owes now, not what the page asked: a page
    // left open past the cancellation or the booking's deletion, a
    // discount, or money that came another way leaves the rest for staff
    // to refund or record.
    const deleted = !doc
    const cancelled = doc?.status === 'cancelled'
    // Money in another currency than the booking's is not its amount:
    // nothing is recorded on it, as for a cancelled one.
    const paidIn = (session.currency ?? '').toLowerCase()
    const owedIn = currencyOf(doc?.payment, req.payload).toLowerCase()
    // Stripe names the currency of every session it completes.
    const foreign = paidIn !== '' && paidIn !== owedIn
    const toward = (session.amount_total ?? 0) - gift
    const owing =
      !doc || cancelled || foreign
        ? 0
        : Math.max(
            0,
            (doc.payment?.amountAgreed ?? 0) - (doc.payment?.amountPaid ?? 0),
          )
    const applied = Math.min(toward, owing)
    if (toward > applied) {
      await recordIncomingPayments({
        payload: req.payload,
        req,
        rows: [
          {
            amount: toward - applied,
            currency: session.currency ?? '',
            key: `${paymentIntentId}:${deleted ? 'deleted' : cancelled ? 'cancelled' : foreign ? 'currency' : 'over'}`,
            memo: `Paid through Stripe for ${booking.collection} ${booking.id}, ${deleted ? 'which was deleted: nothing was recorded on it' : cancelled ? 'already cancelled: nothing was recorded on it' : foreign ? `in ${paidIn.toUpperCase()}, though it is owed in ${owedIn.toUpperCase()}: nothing was recorded on it` : 'more than it owed: what it owed is recorded on it, and this is the rest'}. Refund it in Stripe, or record it by hand, and set this aside saying which.${gift > 0 ? ' The gift paid with it is recorded as a donation, so refund this amount only, not the whole payment.' : ''}`,
            method: 'other',
            raw: {
              bookingCollection: booking.collection,
              bookingId: booking.id,
            },
            receivedAt: paid.paidAt,
            reference: paymentIntentId,
          },
        ],
        source: 'stripe',
      })
    }
    if (!doc || cancelled || foreign) return
    await req.payload.update({
      collection: booking.collection,
      id: booking.id,
      context: {
        skipLinkedStay: true,
        ...skippingHooksOf(booking.collection),
      },
      data: {
        payment: {
          ...(gift > 0 ? { giftGiven: true } : {}),
          ...(applied > 0
            ? {
                entries: withPaymentEntry(doc.payment as never, {
                  amount: applied,
                  method: paid.method,
                  processorMethod: paid.processorMethod,
                  receivedAt: paid.paidAt,
                  reference: paymentIntentId,
                  source: 'processor',
                }),
              }
            : {}),
          checkoutId: session.id,
          paymentId: paymentIntentId,
          processingPaymentId: null,
          processor: 'stripe',
        },
      } as never,
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
  }
  await onLockedBooking(req, booking, async (doc) => {
    if (paid && !recorded(doc?.payment, paymentIntentId)) {
      await recordOn(doc, paid)
    }
    // A refund or dispute whose own event came before this record found
    // nothing then, and is not sent again: applied now, on every delivery.
    await applyRefundsAndDisputes({
      paymentId: paymentIntentId,
      processor: 'stripe',
      req,
    })
  })
}

/**
 * Marks the booking with the intent in progress when a session completes with a
 * method that settles later (a bank debit): its status is `processing` until
 * Stripe says the money cleared or was returned, and meanwhile neither the
 * guest nor the desk is asked for it again. Events arrive in any order: a
 * completion delivered after the clearing finds the intent in the payment
 * entries and marks nothing; one delivered after the booking was cancelled, or
 * paid another way, marks nothing either, since nothing would clear the mark.
 */
const markProcessing = async (
  session: Stripe.Checkout.Session,
  booking: { collection: BookingCollection; id: string },
  req: PayloadRequest,
): Promise<void> => {
  const paymentIntentId = intentOf(session)
  if (!paymentIntentId) return
  await onLockedBooking(req, booking, async (doc) => {
    const payment = doc?.payment as StoredPayment
    if (
      !doc ||
      doc.status === 'cancelled' ||
      payment?.status === 'paid' ||
      recorded(payment, paymentIntentId)
    ) {
      return
    }
    await req.payload.update({
      collection: booking.collection,
      id: booking.id,
      context: {
        skipLinkedStay: true,
        ...skippingHooksOf(booking.collection),
      },
      data: {
        payment: {
          checkoutId: session.id,
          processingPaymentId: paymentIntentId,
          processor: 'stripe',
        },
      },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
  })
}

/**
 * Clears the `processing` marker when the session that set it reports its
 * payment returned, so the booking owes again. A marker set by a later session
 * is left.
 */
const clearProcessing = async (
  session: Stripe.Checkout.Session,
  booking: { collection: BookingCollection; id: string },
  req: PayloadRequest,
): Promise<void> => {
  const paymentIntentId = intentOf(session)
  await onLockedBooking(req, booking, async (doc) => {
    const payment = doc?.payment as StoredPayment
    if (
      !payment?.processingPaymentId ||
      (paymentIntentId && payment.processingPaymentId !== paymentIntentId)
    ) {
      return
    }
    await req.payload.update({
      collection: booking.collection,
      id: booking.id,
      context: {
        skipLinkedStay: true,
        ...skippingHooksOf(booking.collection),
      },
      data: { payment: { processingPaymentId: null } },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
  })
}

/**
 * Handles `checkout.session.completed`: the guest paid, and what Stripe took
 * and the method are recorded. When the method settles later (a bank debit),
 * the session completes unpaid: the booking is marked `processing`, and
 * `handleAsyncPaymentSucceeded` records the payment once it clears, or
 * `handleAsyncPaymentFailed` clears the marker. Either way the Stripe customer
 * is saved on the account when it had none.
 */
const handleCompleted: StripeWebhookHandlers[string] = async ({
  event,
  req,
  stripe,
}) => {
  const session = event.data.object as Stripe.Checkout.Session
  const booking = bookingOf(session, req)
  if (!booking || session.mode !== 'payment') return

  const doc = (await req.payload.findByID({
    collection: booking.collection,
    disableErrors: true,
    id: booking.id,
    depth: 0,
    overrideAccess: true,
    req,
  })) as null | Reservation | Registration
  if (session.payment_status === 'paid') {
    await recordPaidSession(session, booking, req, stripe)
  } else {
    await markProcessing(session, booking, req)
  }

  const customerId =
    typeof session.customer === 'string' ? session.customer : null
  const userId = idOf(doc?.customer)
  if (customerId && userId) {
    await adoptStripeCustomer({ customerId, payload: req.payload, req, userId })
  }
}

/**
 * `checkout.session.expired`: the guest did not pay, or save a card, in
 * time. A registration still due gives its seat back (cancelled, which
 * promotes the waitlist and cancels a linked stay), so an abandoned
 * checkout does not hold a place. One that has paid something already
 * (it grew, and the difference went unpaid) keeps its seat with the
 * difference owing, for the desk. A stay stays as it was: its bed was
 * the coordinator's decision, and the guest may pay again from the
 * account page.
 */
const handleExpired: StripeWebhookHandlers[string] = async ({ event, req }) => {
  const session = event.data.object as Stripe.Checkout.Session
  const booking = bookingOf(session, req)
  if (booking?.collection !== REGISTRATIONS_SLUG) return
  await releaseUnpaidSeat(session, booking.id, req)
}

/**
 * A registration that never paid gives its seat back (cancelled, which
 * promotes the waitlist and tells the guest), when the session was its
 * last and it still owes everything; one that paid something, or was
 * cancelled already, is left. Says whether the seat was released.
 */
const releaseUnpaidSeat = async (
  session: Stripe.Checkout.Session,
  id: string,
  req: PayloadRequest,
): Promise<boolean> => {
  const registration = await req.payload.findByID({
    collection: REGISTRATIONS_SLUG,
    disableErrors: true,
    id,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (
    !registration ||
    registration.payment?.checkoutId !== session.id ||
    registration.payment?.status !== 'due' ||
    (registration.payment.amountPaid ?? 0) > 0 ||
    registration.status === 'cancelled'
  ) {
    return false
  }
  await req.payload.update({
    collection: REGISTRATIONS_SLUG,
    id,
    // Its page is closed already: nothing for the expire job to do.
    context: { checkoutClosed: true, skipRegistrationHooks: true },
    data: { status: 'cancelled' },
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })
  return true
}

/**
 * `checkout.session.async_payment_succeeded`: a method that settles
 * later cleared, and the payment the session completed unpaid is recorded
 * now, as a paid session's is.
 */
const handleAsyncPaymentSucceeded: StripeWebhookHandlers[string] = async ({
  event,
  req,
  stripe,
}) => {
  const session = event.data.object as Stripe.Checkout.Session
  const booking = bookingOf(session, req)
  if (!booking || session.mode !== 'payment') return
  await recordPaidSession(session, booking, req, stripe)
}

/**
 * `checkout.session.async_payment_failed`: the debit a guest paid with was
 * returned. Nothing was recorded, so nothing is rolled back: the mark of
 * the payment in flight comes off, and the booking owes again. A
 * registration with nothing paid gives its seat back, as an expired
 * session does, and is told it is cancelled; a stay keeps its bed, and a
 * registration that paid something its seat, and each is told the
 * payment did not go through and to pay again. The failure is logged
 * too, so it does not vanish.
 */
const handleAsyncPaymentFailed: StripeWebhookHandlers[string] = async ({
  event,
  req,
}) => {
  const session = event.data.object as Stripe.Checkout.Session
  const booking = bookingOf(session, req)
  if (!booking || session.mode !== 'payment') return
  req.payload.logger.warn({
    bookingCollection: booking.collection,
    bookingId: booking.id,
    msg: 'reservation webhook: a payment method that settles later failed to clear. Nothing was recorded for this session.',
    sessionId: session.id,
  })
  await clearProcessing(session, booking, req)
  if (
    booking.collection === REGISTRATIONS_SLUG &&
    (await releaseUnpaidSeat(session, booking.id, req))
  ) {
    return
  }
  const doc = (await req.payload.findByID({
    collection: booking.collection,
    disableErrors: true,
    id: booking.id,
    depth: 1,
    overrideAccess: true,
    req,
  })) as null | Reservation | Registration
  if (!doc || doc.status === 'cancelled' || doc.payment?.status !== 'due')
    return
  if (booking.collection === REGISTRATIONS_SLUG) {
    await sendRegistrationEmail({
      kind: 'paymentFailed',
      payload: req.payload,
      req,
      registration: doc as Registration,
    })
  } else {
    await sendStayEmail({
      kind: 'paymentFailed',
      payload: req.payload,
      req,
      reservation: doc as Reservation,
    })
  }
}

/**
 * The Stripe events the plugin handles, registered on the payment plugin's
 * webhook route.
 */
export const RESERVATION_STRIPE_WEBHOOKS: StripeWebhookHandlers = {
  'checkout.session.async_payment_failed': handleAsyncPaymentFailed,
  'checkout.session.async_payment_succeeded': handleAsyncPaymentSucceeded,
  'checkout.session.completed': handleCompleted,
  'checkout.session.expired': handleExpired,
}
