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
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'
import {
  applyRefundsAndDisputes,
  recordIncomingPayments,
} from '@pravahaone/payload-payment'
import {
  linkStripeCustomer,
  ensureStripeCustomer,
  isStripeConfigured,
  getStripeCheckoutLocale,
  getStripeClient,
  getStripePaidWith,
  getStripeSiteMark,
  type StripeWebhookHandlers,
} from '@pravahaone/payload-payment/stripe'
import { getId } from '@pravahaone/shared'
import {
  lockRow,
  createRefusalError,
  withTransaction,
} from '@pravahaone/shared/payload'

import { sendRegistrationEmail } from '../email/registration'
import { sendStayEmail } from '../email/stay'
import {
  RESERVATIONS_PATH,
  REGISTRATIONS_PATH,
  buildTicketLinkPath,
} from '../lib/routes'
import { getReservationMessages, type ReservationMessages } from '../messages'
import { getCurrency } from '../options'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Reservation, Registration, User } from '../types'
import { buildBookingRevenueMetadata } from './build-booking-revenue-metadata'
import { addPaymentEntry } from './ledger'
import { buildSkipHooksContext } from './skip-hooks'
import { computeTicketCode, computeTicketLinkKey } from './ticket-code'

/** A collection of bookings: the stays or the registrations. */
export type BookingCollection =
  | typeof RESERVATIONS_SLUG
  | typeof REGISTRATIONS_SLUG

/** A booking of either kind. */
type Booking = Reservation | Registration

const isBookingCollection = (value: unknown): value is BookingCollection =>
  value === RESERVATIONS_SLUG || value === REGISTRATIONS_SLUG

/**
 * Returns the path of a booking's account page, where Checkout returns the
 * guest.
 */
const buildAccountPath = (
  payload: Payload,
  collection: BookingCollection,
  locale: string,
) =>
  `${payload.config.serverURL}/${locale}${collection === REGISTRATIONS_SLUG ? REGISTRATIONS_PATH : RESERVATIONS_PATH}`

/**
 * Returns a URL with one more query pair, whether or not it already has a
 * query.
 */
const withQuery = (url: string, pair: string) =>
  `${url}${url.includes('?') ? '&' : '?'}${pair}`

/**
 * Returns the URL of a visitor's registration ticket, with the key its email
 * carries.
 */
const visitorTicketUrl = (
  payload: Payload,
  id: number | string,
  locale: string,
) => {
  const code = computeTicketCode(payload.secret, id)
  return `${payload.config.serverURL}${buildTicketLinkPath(locale, code, computeTicketLinkKey(payload.secret, code))}`
}

/**
 * Returns a visitor's email address on their booking; a stay is paid from its
 * account.
 */
const getVisitorAddress = (
  booking: { guest?: null | { email?: null | string } },
  collection: BookingCollection,
): string => {
  const address = booking.guest?.email
  if (collection !== REGISTRATIONS_SLUG || !address) {
    // server-string: no page opens a payment for a booking no one can pay
    throw new APIError('This booking has no one to pay it.', 400)
  }
  return address
}

/**
 * How long a registration's seat is held for payment before the Checkout
 * session expires, in minutes.
 */
const REGISTRATION_CHECKOUT_MINUTES = 30

/**
 * Creates a Stripe-hosted Checkout session for what a booking owes and returns
 * its URL: the guest's card or bank details reach only Stripe, and the webhook
 * records the result. The payment methods are the app's Stripe Dashboard
 * settings, offered by Stripe for the session's currency and amount. The
 * session is on the account's Stripe customer, or a visitor's address as a
 * Stripe guest, and names the booking in its metadata, which is how the webhook
 * finds it.
 *
 * Its id is stored on the booking, so a second call returns the same session
 * while it is open and asks what is owed now. A stored session the guest has
 * paid, whose payment the booking does not hold yet, refuses a new one
 * (`paidAndUnrecorded`). A registration's session expires after
 * `REGISTRATION_CHECKOUT_MINUTES`, and the expiry frees the seat.
 */
export const createBookingCheckout = async ({
  booking,
  collection,
  givenWithValue,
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
   * What the booking is estimated to be worth, for the receipt of a donation
   * paid with it (a stay's, from its stay type's value of a night).
   */
  givenWithValue?: null | number
  locale: string
  req: PayloadRequest
  title: string
  /**
   * The member paying; `null` for a visitor's registration, paid from its
   * ticket's link.
   */
  user: null | User
}): Promise<string> => {
  if (!isStripeConfigured(req.payload)) {
    throw createRefusalError(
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
    throw createRefusalError(
      409,
      'reservation.refusals.paymentProcessing',
      'A payment for this booking is still being processed.',
    )
  }
  if (amount <= 0 || payment?.status !== 'due') {
    throw createRefusalError(
      400,
      'reservation.refusals.nothingToPay',
      'There is nothing to pay for this booking.',
    )
  }
  if (payment.settlement !== 'now') {
    throw createRefusalError(
      400,
      'reservation.refusals.notPaidOnline',
      'This booking is not paid online.',
    )
  }

  const stripe = getStripeClient(req.payload)
  // A donation (`payment.donation`) is charged with the first payment made
  // here, as its own line.
  const donation =
    !payment.donationPaid && (payment.donation ?? 0) > 0
      ? (payment.donation ?? 0)
      : 0
  // An open session for what is owed now is reused; one priced before the
  // booking changed is expired once its replacement is stored. Two clicks
  // on "Pay" at once take turns here, so the second reuses the first's.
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
      // Paid there, but not yet in the payment entries the amount above was
      // read from: what is owed is not known until Stripe's event records it.
      if (paidAndUnrecorded(open, payment, getCurrency(payment, req.payload))) {
        throw createRefusalError(
          409,
          'reservation.refusals.paymentProcessing',
          'A payment for this booking is still being processed.',
        )
      }
      if (open?.status === 'open' && open.url) {
        if (open.amount_total === amount + donation) {
          return { stale: null, url: open.url }
        }
        stale = open.id
      }
    }

    // A member pays as the account's Stripe customer and may save the method
    // for next time; a visitor pays as a Stripe guest at the booking's
    // address and returns to the ticket its link opens.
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
      : { customer_email: getVisitorAddress(booking, collection) }
    const returnTo = user
      ? buildAccountPath(req.payload, collection, locale)
      : visitorTicketUrl(req.payload, booking.id, locale)
    // The revenue's kind and location go on the session and on the payment,
    // which the processor's balance and payout reports show. The donation's
    // metadata, which the donation plugin reads, says how much of the charge
    // it is; the payment entries leave it out. The app's marker tells its
    // sessions from those of another app sharing the Stripe account.
    const bookingMetadata = {
      bookingCollection: collection,
      bookingId: String(booking.id),
      ...(await buildBookingRevenueMetadata({
        booking,
        collection,
        payload: req.payload,
        req,
      })),
      ...(donation > 0
        ? { donationAmount: String(donation), givenWith: title }
        : {}),
      ...(donation > 0 && givenWithValue
        ? { givenWithValue: String(givenWithValue) }
        : {}),
      ...getStripeSiteMark(req.payload).metadata,
    }
    // The checkout's line in the guest's language: the event's title in
    // their language, with Payload's locale fallback, or the word for a stay.
    // Read apart from the caller's read, which is in the default language
    // because an event's publication is kept per language.
    const eventId =
      collection === REGISTRATIONS_SLUG ? getId(booking.event) : undefined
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
              // In the transaction, without writing the locale onto it.
              req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
              select: { title: true },
            })
            .catch(() => null)
    const line =
      typeof read?.title === 'string' && read.title
        ? read.title
        : eventId === undefined
          ? ((await getReservationMessages(locale)) as ReservationMessages)
              .reservation.ticket.stay
          : title
    const session = await stripe.checkout.sessions.create({
      cancel_url: withQuery(returnTo, 'checkout=cancelled'),
      ...payer,
      ...(collection === REGISTRATIONS_SLUG
        ? {
            // Stripe's minimum is thirty minutes after it creates the session,
            // by its own clock; the margin covers the request's time.
            expires_at:
              Math.floor(Date.now() / 1000) +
              REGISTRATION_CHECKOUT_MINUTES * 60 +
              60,
          }
        : {}),
      line_items: [
        {
          price_data: {
            currency: getCurrency(payment, req.payload),
            product_data: { name: line },
            unit_amount: amount,
          },
          quantity: 1,
        },
        ...(donation > 0
          ? [
              {
                price_data: {
                  currency: getCurrency(payment, req.payload),
                  product_data: {
                    name: await donationLine(req.payload, locale, req),
                  },
                  unit_amount: donation,
                },
                quantity: 1,
              },
            ]
          : []),
      ],
      locale: getStripeCheckoutLocale(req.payload, locale),
      metadata: bookingMetadata,
      mode: 'payment',
      payment_intent_data: { metadata: bookingMetadata },
      success_url: withQuery(returnTo, 'checkout=paid'),
    })
    if (!session.url) {
      throw createRefusalError(
        502,
        'reservation.refusals.paymentPageFailed',
        'Stripe did not return a payment page.',
      )
    }

    await req.payload.update({
      collection,
      id: booking.id,
      context: { skipLinkedStay: true, ...buildSkipHooksContext(collection) },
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

/**
 * Returns the donation's line on the Stripe checkout, in the guest's
 * language, the site's name read in the request's transaction.
 */
const donationLine = async (
  payload: Payload,
  locale: string,
  req: PayloadRequest,
): Promise<string> => {
  const { site } = await buildSiteEmailContext(payload, locale, req)
  const strings = (
    (await getReservationMessages(locale)) as ReservationMessages
  ).reservation.money.donation
  return formatMessage(locale, strings.line, { site: site.name })
}

/**
 * Returns the donation part of a paid session's total: a whole amount below the
 * total, or 0.
 */
const getDonationAmount = (session: Stripe.Checkout.Session): number => {
  const donation = Number(session.metadata?.donationAmount)
  return Number.isInteger(donation) &&
    donation > 0 &&
    donation < (session.amount_total ?? 0)
    ? donation
    : 0
}

/**
 * Returns the booking a Checkout session names, when it names one of this
 * app's: never one another app sharing the Stripe account made, whose booking
 * of the same id is not this app's.
 */
const getBooking = (session: Stripe.Checkout.Session, req: PayloadRequest) => {
  if (getStripeSiteMark(req.payload).madeElsewhere(session.metadata))
    return null
  const collection = session.metadata?.bookingCollection
  const id = session.metadata?.bookingId
  return isBookingCollection(collection) && id ? { collection, id } : null
}

/**
 * Returns the id of the payment intent a Checkout session paid, or is paying,
 * with.
 */
const getPaymentIntentId = (session: Stripe.Checkout.Session): null | string =>
  typeof session.payment_intent === 'string'
    ? session.payment_intent
    : (session.payment_intent?.id ?? null)

/** A booking's stored payment: the parts the webhooks read. */
type StoredPayment = {
  entries?: { reference?: null | string }[] | null
  status?: null | string
  paymentId?: null | string
  processingPaymentId?: null | string
}

/**
 * Writes a booking's payment group from what it holds now, read under its lock
 * in a transaction. The payment entries are written back whole, so a desk or
 * the inbox recording money on the same booking at that moment waits instead of
 * losing an entry. A booking deleted since its checkout opened is `null`. A
 * throw rolls back, and Stripe delivers the event again.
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

/** Returns whether the booking's payment entries already hold the intent. */
const recorded = (
  payment: null | StoredPayment | undefined,
  paymentIntentId: string,
): boolean =>
  payment?.paymentId === paymentIntentId ||
  Boolean(
    payment?.entries?.some((entry) => entry.reference === paymentIntentId),
  )

/**
 * Retrieves a stored Checkout session with its intent, or `null` when Stripe
 * cannot say.
 */
const retrievePage = (
  stripe: Stripe,
  id: string,
): Promise<null | Stripe.Checkout.Session> =>
  stripe.checkout.sessions
    .retrieve(id, { expand: ['payment_intent'] })
    .catch(() => null)

/**
 * Returns whether a Checkout session took a payment the booking's payment
 * entries, as read, do not hold: complete, and paid or with a debit still
 * clearing, because Stripe's event has not arrived or has not been recorded. A
 * returned debit counts as nothing taken, as does a session with no intent or
 * one paid in another currency than the booking's, since the webhook records
 * neither on the booking.
 */
const paidAndUnrecorded = (
  page: null | Stripe.Checkout.Session,
  payment: null | StoredPayment | undefined,
  currency: string,
): boolean => {
  const intentId = page?.status === 'complete' ? getPaymentIntentId(page) : null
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
 * Returns whether the booking's stored Checkout session took a payment its
 * payment entries, as read, do not hold yet. `false` when Stripe is not set up
 * or cannot be reached, since a session that cannot be read is no proof of
 * payment.
 */
export const isCheckoutPaidButUnrecorded = async (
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
  if (!checkoutId || !isStripeConfigured(req.payload)) return false
  return paidAndUnrecorded(
    await retrievePage(getStripeClient(req.payload), checkoutId),
    payment,
    getCurrency(payment, req.payload),
  )
}

/**
 * Returns what became of a Stripe payment a booking did not take whole, as
 * the clause of the payments inbox memo that says it.
 */
const getUnappliedOutcome = ({
  cancelled,
  deleted,
  foreign,
  owedIn,
  paidIn,
}: {
  cancelled: boolean
  deleted: boolean
  foreign: boolean
  owedIn: string
  paidIn: string
}): string => {
  if (deleted) return 'which was deleted: nothing was recorded on it'
  if (cancelled) return 'already canceled: nothing was recorded on it'
  if (foreign) {
    const paidCurrency = paidIn.toUpperCase()
    const owedCurrency = owedIn.toUpperCase()
    return `in ${paidCurrency}, though it is owed in ${owedCurrency}: nothing was recorded on it`
  }
  return 'more than it owed: what it owed is recorded on it, and this is the rest'
}

/**
 * Records a paid session's payment as a payment entry: what Stripe took toward
 * the booking, up to what it still owes (the donation plugin records the
 * donation, and anything over is raised in the payments inbox), the method,
 * read from the charge, and the intent as the reference. Idempotent by the
 * reference, since Stripe may deliver the event twice and a method that settles
 * later reports the same session on `checkout.session.completed` and again when
 * it clears. Recording clears the `processing` marker. A refund or dispute
 * Stripe reported before the payment was recorded is applied in the same write
 * (`applyRefundsAndDisputes`).
 */
const recordPaidSession = async (
  session: Stripe.Checkout.Session,
  booking: { collection: BookingCollection; id: string },
  req: PayloadRequest,
  stripe: Stripe,
): Promise<void> => {
  if (session.payment_status !== 'paid') return
  const paymentIntentId = getPaymentIntentId(session)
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
    : await getStripePaidWith(stripe, paymentIntentId)
  const donation = getDonationAmount(session)
  const recordOn = async (
    doc: Booking | null,
    paid: Awaited<ReturnType<typeof getStripePaidWith>>,
  ): Promise<void> => {
    // The booking takes what it owes now, not what the checkout asked: a
    // checkout left open past a cancellation or deletion, a discount, or
    // money that came another way leaves the rest for staff to refund or
    // record.
    const deleted = !doc
    const cancelled = doc?.status === 'cancelled'
    // Money in another currency than the booking's is not its amount:
    // nothing is recorded on it, as for a cancelled one.
    const paidIn = (session.currency ?? '').toLowerCase()
    const owedIn = getCurrency(doc?.payment, req.payload).toLowerCase()
    // Stripe names the currency of every session it completes.
    const foreign = paidIn !== '' && paidIn !== owedIn
    const toward = (session.amount_total ?? 0) - donation
    const owing =
      !doc || cancelled || foreign
        ? 0
        : Math.max(
            0,
            (doc.payment?.amountAgreed ?? 0) - (doc.payment?.amountPaid ?? 0),
          )
    const applied = Math.min(toward, owing)
    if (toward > applied) {
      const bookingName = `${booking.collection} ${booking.id}`
      const paidFor = `Paid through Stripe for ${bookingName}`
      const outcome = getUnappliedOutcome({
        cancelled,
        deleted,
        foreign,
        owedIn,
        paidIn,
      })
      const whatToDo =
        'Refund it in Stripe, or record it by hand, and set this aside saying which.'
      const donationNote =
        donation > 0
          ? ' The donation paid with it is recorded as a donation, so refund this amount only, not the whole payment.'
          : ''
      await recordIncomingPayments({
        payload: req.payload,
        req,
        rows: [
          {
            amount: toward - applied,
            currency: session.currency ?? '',
            key: `${paymentIntentId}:${deleted ? 'deleted' : cancelled ? 'cancelled' : foreign ? 'currency' : 'over'}`,
            memo: `${paidFor}, ${outcome}. ${whatToDo}${donationNote}`,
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
        ...buildSkipHooksContext(booking.collection),
      },
      data: {
        payment: {
          ...(donation > 0 ? { donationPaid: true } : {}),
          ...(applied > 0
            ? {
                entries: addPaymentEntry(doc.payment as never, {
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
  const paymentIntentId = getPaymentIntentId(session)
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
        ...buildSkipHooksContext(booking.collection),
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
 * is left. Returns whether a marker was cleared.
 */
const clearProcessing = async (
  session: Stripe.Checkout.Session,
  booking: { collection: BookingCollection; id: string },
  req: PayloadRequest,
): Promise<boolean> => {
  const paymentIntentId = getPaymentIntentId(session)
  let cleared = false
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
        ...buildSkipHooksContext(booking.collection),
      },
      data: { payment: { processingPaymentId: null } },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
    cleared = true
  })
  return cleared
}

/**
 * Forgets the booking's stored Checkout session when it is the one whose
 * payment was returned: it takes no payment any more. Returns whether it was
 * forgotten, which only a first delivery of the failure finds to do.
 */
const forgetCheckout = async (
  session: Stripe.Checkout.Session,
  booking: { collection: BookingCollection; id: string },
  req: PayloadRequest,
): Promise<boolean> => {
  let forgotten = false
  await onLockedBooking(req, booking, async (doc) => {
    const payment = doc?.payment as undefined | { checkoutId?: null | string }
    if (payment?.checkoutId !== session.id) return
    await req.payload.update({
      collection: booking.collection,
      id: booking.id,
      context: {
        skipLinkedStay: true,
        ...buildSkipHooksContext(booking.collection),
      },
      data: { payment: { checkoutId: null } },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
    forgotten = true
  })
  return forgotten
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
  const booking = getBooking(session, req)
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
  const userId = getId(doc?.customer)
  if (customerId && userId) {
    await linkStripeCustomer({ customerId, payload: req.payload, req, userId })
  }
}

/**
 * Handles `checkout.session.expired`: the guest did not pay, or save a card, in
 * time. A registration still owing everything is cancelled, which frees its
 * seat, promotes the waitlist and cancels a linked stay. One that has paid
 * something (it grew, and the difference went unpaid) keeps its seat with the
 * difference owed, for the desk. A stay stays as it was, since its bed was the
 * coordinator's decision; the guest may pay again from the account page.
 */
const handleExpired: StripeWebhookHandlers[string] = async ({ event, req }) => {
  const session = event.data.object as Stripe.Checkout.Session
  const booking = getBooking(session, req)
  if (booking?.collection !== REGISTRATIONS_SLUG) return
  await releaseUnpaidSeat(session, booking.id, req)
}

/**
 * Cancels a registration that never paid, which frees its seat, promotes the
 * waitlist and tells the guest, when the session was its last and it still owes
 * everything; one that paid something, or is already cancelled, is left.
 * Returns whether the seat was freed.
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
    // Its checkout is already expired, so the expire job has nothing to do.
    context: { checkoutClosed: true, skipRegistrationHooks: true },
    data: { status: 'cancelled' },
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })
  return true
}

/**
 * Handles `checkout.session.async_payment_succeeded`: a method that settles
 * later cleared, and the payment the session completed unpaid is recorded now,
 * as a paid session's is.
 */
const handleAsyncPaymentSucceeded: StripeWebhookHandlers[string] = async ({
  event,
  req,
  stripe,
}) => {
  const session = event.data.object as Stripe.Checkout.Session
  const booking = getBooking(session, req)
  if (!booking || session.mode !== 'payment') return
  await recordPaidSession(session, booking, req, stripe)
}

/**
 * Handles `checkout.session.async_payment_failed`: the guest's debit was
 * returned. Nothing was recorded, so nothing is rolled back: the `processing`
 * marker is cleared, and the booking owes again. A registration with nothing
 * paid is cancelled, as for an expired session; a stay keeps its bed and a
 * registration that paid something its seat, and each guest is told once that
 * the payment did not go through and to pay again, whether or not the marker
 * was ever set. The failure is also logged.
 */
const handleAsyncPaymentFailed: StripeWebhookHandlers[string] = async ({
  event,
  req,
}) => {
  const session = event.data.object as Stripe.Checkout.Session
  const booking = getBooking(session, req)
  if (!booking || session.mode !== 'payment') return
  req.payload.logger.warn({
    bookingCollection: booking.collection,
    bookingId: booking.id,
    msg: 'reservation webhook: a payment method that settles later failed to clear. Nothing was recorded for this session.',
    sessionId: session.id,
  })
  // One transaction: a mail that cannot be queued leaves the marker and the
  // stored session for Stripe's next delivery to clear and tell.
  await withTransaction(req, async () => {
    const cleared = await clearProcessing(session, booking, req)
    if (
      booking.collection === REGISTRATIONS_SLUG &&
      (await releaseUnpaidSeat(session, booking.id, req))
    ) {
      return
    }
    // Stripe may deliver the event again: the delivery that cleared the
    // marker or forgot the session has told the guest.
    const forgotten = await forgetCheckout(session, booking, req)
    if (!cleared && !forgotten) return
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
  })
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
