import type Stripe from 'stripe'

import type { PayloadRequest, Where } from 'payload'
import { email as checkEmail } from 'payload/shared'

import {
  applyRefundsAndDisputes,
  INCOMING_PAYMENTS_SLUG,
  recordIncomingPayments,
  recordRefund,
} from '@pravahaone/payload-payment'
import {
  formatAmount,
  type CurrencyCode,
} from '@pravahaone/payload-payment/lib'
import {
  linkStripeCustomer,
  getStripePaidWith,
  isStripeResourceMissing,
  getStripeSiteMark,
  type StripePaidWith,
  type StripeWebhookHandler,
  type StripeWebhookHandlers,
} from '@pravahaone/payload-payment/stripe'
import {
  getFormattingLocale,
  getId,
  isZoneName,
  getSiteCountry,
} from '@pravahaone/shared'
import { withTransaction, throwOnBulkErrors } from '@pravahaone/shared/payload'

import { resolveDonationLocation } from '../collections/donation-location'
import { getAccountParty } from '../collections/donation-party'
import {
  sendDonationPaymentFailedEmail,
  sendDonationPaymentFailedNotice,
} from '../email/payment-failed'
import { isCurrencyCode } from '../lib/currency'
import { isRecurringDonationStatus } from '../lib/recurring-status'
import { getDonationOptions } from '../options'
import { getRecipient } from '../server/recipient'
import { sendReceiptNow } from '../server/send-receipt-now'
import { LOCATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'
import type { Location } from '../types.fallback'

const STRIPE_PROCESSOR = 'stripe' as const

/**
 * The `metadata.paymentType` of a donation's checkout session. The app's one
 * webhook route runs every plugin's handlers for an event, and another
 * plugin's checkout carries the same signed-in payer, so a session is a
 * donation only when it says so.
 */
export const DONATION_PAYMENT_TYPE = 'donation'

const isDonationSession = (session: Stripe.Checkout.Session): boolean =>
  session.metadata?.paymentType === DONATION_PAYMENT_TYPE

/**
 * Returns the donation another plugin's checkout put beside its own price, as
 * its own line: the metadata's `donationAmount`, a whole amount below the
 * session's total; `givenWith`, what it came with; and `givenWithValue`, what
 * that is estimated to be worth where the plugin knows. Only that amount of
 * the session is a donation.
 */
const getSessionDonation = (
  session: Stripe.Checkout.Session,
): null | { amount: number; givenWith?: string; givenWithValue?: number } => {
  const amount = Number(session.metadata?.donationAmount)
  if (!Number.isInteger(amount) || amount <= 0) return null
  if (amount >= (session.amount_total ?? 0)) return null
  const value = Number(session.metadata?.givenWithValue)
  return {
    amount,
    givenWith: session.metadata?.givenWith || undefined,
    givenWithValue: Number.isInteger(value) && value > 0 ? value : undefined,
  }
}

/**
 * Returns the currency a charge was taken in (the plugin's where Stripe names
 * none) when it is a currency; else `null`, and logs an error for staff to
 * refund or record the charge by hand. A donation keeps the currency it was
 * paid in. A code that is not a currency cannot be raised in the payments
 * inbox either; Stripe is answered all the same, since delivering the event
 * again cannot change its currency.
 */
function resolveTakenCurrency(
  raw: string | null | undefined,
  req: PayloadRequest,
  charge: { amount: number; context: string; reference: null | string },
): CurrencyCode | null {
  const lowered = (
    raw ?? getDonationOptions(req.payload).currency
  ).toLowerCase()
  if (isCurrencyCode(lowered)) return lowered
  req.payload.logger.error({
    ...charge,
    msg: 'donations webhook: a charge in a code that is not a currency was neither recorded nor receipted; refund it in Stripe, or record it by hand.',
    reportedCurrency: raw,
  })
  return null
}

/** Who a donation is from, as the donation records it. */
type DonationParty = {
  donor?: string
  email: string
  name?: null | string
  preferredLocale?: null | string
}

/**
 * Returns who a session's donation is from: the account whose `publicId` is
 * its `client_reference_id`, else the account whose Stripe customer it names,
 * which a signed-in checkout always sets; with the account's email and name,
 * else those the donor gave Stripe's page. `null` where there is no email the
 * `email` field accepts.
 */
async function getDonorParty(
  session: Stripe.Checkout.Session,
  req: PayloadRequest,
): Promise<DonationParty | null> {
  const where: undefined | Where = session.client_reference_id
    ? { publicId: { equals: session.client_reference_id } }
    : typeof session.customer === 'string'
      ? { stripeCustomerId: { equals: session.customer } }
      : undefined
  const matches = where
    ? (
        await req.payload.find({
          collection: getDonationOptions(req.payload).slugMap.users,
          depth: 0,
          limit: 5,
          pagination: false,
          overrideAccess: true,
          req,
          where,
        })
      ).docs
    : []
  // A publicId is not unique: where two accounts share one, the
  // Stripe customer the session carries, which is unique, says whose it is.
  const account = (
    matches.length > 1
      ? matches.find(
          (doc) =>
            (doc as { stripeCustomerId?: null | string }).stripeCustomerId ===
            session.customer,
        )
      : matches[0]
  ) as
    | undefined
    | { email?: null | string; id: number | string; name?: null | string }
  const email =
    account?.email || session.customer_details?.email || session.customer_email
  // An email Stripe took that the `email` field refuses is raised, not
  // thrown on: Stripe would deliver the event again for days.
  if (!email || checkEmail(email, { req, required: true } as never) !== true) {
    return null
  }
  return {
    ...(account ? { donor: String(account.id) } : {}),
    email,
    name: account?.name || session.customer_details?.name,
    preferredLocale: session.metadata?.locale,
  }
}

/**
 * Raises a paid session with no email the `email` field accepts in the
 * payments inbox, rather than dropping it, for staff to record or refund.
 */
async function raiseUnaddressed(
  session: Stripe.Checkout.Session,
  amount: number,
  req: PayloadRequest,
): Promise<void> {
  // A monthly donation's by its subscription, which its later charges name.
  const subscription =
    typeof session.subscription === 'string' ? session.subscription : null
  const reference =
    subscription ??
    (typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.id)
  req.payload.logger.error({
    clientReferenceId: session.client_reference_id,
    msg: 'donations webhook: the session has no email the ledger takes; raised in the payments inbox.',
    reference,
  })
  const notRecorded =
    'A payment through Stripe for a donation came with no email the ledger takes, so it was not recorded and no receipt was sent.'
  const whatToDo =
    'Record it by hand, or refund it in Stripe, and set this aside saying which.'
  const monthlyNote = subscription
    ? ' It is monthly: Stripe keeps charging until the subscription is cancelled there, and each charge is raised here.'
    : ''
  await recordIncomingPayments({
    payload: req.payload,
    req,
    rows: [
      {
        amount,
        currency: session.currency ?? '',
        key: `${reference}:no-donor`,
        memo: `${notRecorded} ${whatToDo}${monthlyNote}`,
        method: 'other',
        raw: { clientReferenceId: session.client_reference_id ?? null },
        receivedAt: new Date().toISOString(),
        reference,
      },
    ],
    source: 'stripe',
  })
}

/**
 * Returns the location the session's donor chose on the donate form, from the
 * slug in the session's metadata; `undefined` for none, a slug no location
 * has, or an app without locations, and the donation takes the main location.
 */
const locationFromMetadata = async (
  metadata: null | Stripe.Metadata | undefined,
  req: PayloadRequest,
): Promise<Location['id'] | undefined> => {
  const slug = metadata?.location
  if (!slug || !getDonationOptions(req.payload).places) return undefined
  const location = await req.payload.findOne({
    collection: LOCATIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
    select: {},
    where: { slug: { equals: slug } },
  })
  return location?.id
}

/**
 * Returns what the donor added to cover the processor's fee, as the checkout
 * put it in the metadata; `undefined` where it is not a whole amount below the
 * charge.
 */
const coveredFeeFromMetadata = (
  metadata: null | Stripe.Metadata | undefined,
  charge: number,
): number | undefined => {
  const fee = Number(metadata?.coveredFee)
  return Number.isInteger(fee) && fee > 0 && fee < charge ? fee : undefined
}

/**
 * Creates the donation for a completed Stripe charge (a one-time checkout or
 * a recurring donation's invoice) and sends its receipt at once.
 *
 * One transaction holds the donation, what already went back of the charge (a
 * refund or dispute whose event came first and will not come again) and the
 * receipt, which the messaging plugin queues with it: a donation that no
 * longer stands is not receipted, and a failure leaves nothing for Stripe's
 * retry to skip.
 *
 * A charge already recorded, by `processorReference`, is not recorded again,
 * so an event Stripe delivers twice counts and receipts the donation once.
 */
async function createDonationFromCharge({
  amount,
  coveredFee,
  currency,
  processorReference,
  givenWith,
  givenWithValue,
  location,
  paidWith,
  party,
  paymentId,
  req,
  timezone,
}: {
  amount: number
  /** Of the amount, what the donor added to cover the processor's fee. */
  coveredFee?: number
  currency: CurrencyCode
  /** Stripe's id for the charge: the payment intent, or a month's invoice. */
  processorReference: string
  /** What the donation came with, when it was a line in another payment. */
  givenWith?: string
  /** What that is estimated to be worth, where the other plugin said. */
  givenWithValue?: number
  /** The location the donation is for; none gives the main location. */
  location?: Location['id'] | null
  /**
   * What paid and when, read from the charge: the payment plugin's method and
   * the processor's name for it.
   */
  paidWith: Pick<
    StripePaidWith,
    'amountRefunded' | 'disputed' | 'method' | 'paidAt' | 'processorMethod'
  >
  party: DonationParty
  /** The processor's id of the payment, which its refunds and disputes name. */
  paymentId?: string
  req: PayloadRequest
  /**
   * The donor's time zone, as their browser gave it at checkout; none gives
   * the location's.
   */
  timezone?: null | string
}): Promise<void> {
  // A charge recorded already is not recorded again. Two deliveries that
  // race past the find meet the unique `processorReference`: the second
  // create fails, Stripe retries it, and the retry finds the first.
  await withTransaction(req, async () => {
    const existing = await req.payload.findOne({
      collection: 'donations',
      depth: 0,
      overrideAccess: true,
      req,
      select: {},
      where: { processorReference: { equals: processorReference } },
    })
    if (existing) return
    const where = await resolveDonationLocation(req, location)

    // Read as the plugin's type: an app with no generated types gets the
    // fallback type rather than Payload's untyped document.
    let donation = (await req.payload.create({
      collection: 'donations',
      data: {
        amount,
        ...(coveredFee ? { coveredFee } : {}),
        currency,
        // When the charge was made, not when its event got here.
        donatedAt: paidWith.paidAt,
        ...party,
        externalReference: processorReference,
        processorReference,
        ...(givenWith ? { givenWith } : {}),
        ...(givenWith && givenWithValue ? { givenWithValue } : {}),
        location: where,
        method: paidWith.method,
        ...(paidWith.processorMethod
          ? { processorMethod: paidWith.processorMethod }
          : {}),
        // A donation the processor took is the organization's own to receipt.
        receiptedBy: 'organization',
        status: 'completed',
        ...(timezone ? { timezone } : {}),
      },
      depth: 1,
      overrideAccess: true,
      req,
    })) as Donation
    if (paymentId && (paidWith.amountRefunded || paidWith.disputed)) {
      await applyRefundsAndDisputes({
        paymentId,
        processor: STRIPE_PROCESSOR,
        req,
      })
      donation = (await req.payload.findByID({
        collection: 'donations',
        depth: 1,
        id: donation.id,
        overrideAccess: true,
        req,
      })) as Donation
    }
    if (donation.status !== 'completed') return
    await sendReceiptNow({ donation, req, source: 'donations webhook' })
  })
}

/**
 * Records a one-time donation from a paid Checkout Session, for
 * `checkout.session.completed` and `checkout.session.async_payment_succeeded`.
 * It records the whole charge of a session the donate page started
 * (`isDonationSession`) and only the donation of another plugin's session
 * that carries one (`getSessionDonation`). It skips any other session, and
 * one another app on the Stripe account made (`getStripeSiteMark`).
 */
async function recordOneTimeDonationFromSession(
  session: Stripe.Checkout.Session,
  req: PayloadRequest,
  stripe: Stripe,
): Promise<void> {
  if (session.mode !== 'payment') return
  if (getStripeSiteMark(req.payload).madeElsewhere(session.metadata)) return
  const donation = isDonationSession(session)
    ? null
    : getSessionDonation(session)
  if (!isDonationSession(session) && !donation) return

  if (!session.payment_intent || typeof session.payment_intent !== 'string')
    return
  if (session.payment_status !== 'paid') return

  const amount = donation?.amount ?? session.amount_total ?? 0
  const party = await getDonorParty(session, req)
  if (!party) return raiseUnaddressed(session, amount, req)

  const currency = resolveTakenCurrency(session.currency, req, {
    amount,
    context: 'recordOneTimeDonationFromSession',
    reference: session.payment_intent,
  })
  if (!currency) return
  await createDonationFromCharge({
    amount,
    coveredFee: donation
      ? undefined
      : coveredFeeFromMetadata(session.metadata, amount),
    currency,
    processorReference: session.payment_intent,
    givenWith: donation?.givenWith,
    givenWithValue: donation?.givenWithValue,
    location: await locationFromMetadata(session.metadata, req),
    paidWith: await getStripePaidWith(stripe, session.payment_intent),
    party,
    paymentId: session.payment_intent,
    req,
    timezone: session.metadata?.timezone,
  })
}

/**
 * Handles `checkout.session.completed`, for one-time and monthly donations.
 *
 * In payment mode it records the donation where the session is already paid
 * (a card, a wallet). A bank debit is still unpaid here and is recorded by
 * `checkout.session.async_payment_succeeded` once it clears. In subscription
 * mode it creates the recurring donation only: every charge, the first
 * included, is recorded by `invoice.paid` once Stripe collects it.
 */
const handleCheckoutSessionCompleted: StripeWebhookHandler = async ({
  event,
  req,
  stripe,
}) => {
  const session = event.data.object as Stripe.Checkout.Session

  if (session.mode === 'payment') {
    await recordOneTimeDonationFromSession(session, req, stripe)
    return
  }

  if (
    session.mode === 'subscription' &&
    isDonationSession(session) &&
    !getStripeSiteMark(req.payload).madeElsewhere(session.metadata)
  ) {
    const party = await getDonorParty(session, req)
    if (!party) {
      return raiseUnaddressed(session, session.amount_total ?? 0, req)
    }

    const subscriptionId =
      typeof session.subscription === 'string' ? session.subscription : null
    const customerId =
      typeof session.customer === 'string' ? session.customer : null

    if (!subscriptionId || !customerId) return

    const existing = await req.payload.findOne({
      collection: 'recurring-donations',
      depth: 0,
      overrideAccess: true,
      req,
      select: {},
      where: { processorReference: { equals: subscriptionId } },
    })

    if (existing) return

    // An update may have come before this event, so the recurring donation
    // starts as Stripe holds the subscription now.
    const current = await subscriptionNow(stripe, subscriptionId, req, {
      canceled_at: null,
      id: subscriptionId,
      status: 'active',
    })
    const amount = session.amount_total ?? 0
    const currency = resolveTakenCurrency(session.currency, req, {
      amount,
      context: 'handleCheckoutSessionCompleted',
      reference: subscriptionId,
    })
    if (!currency) return
    const donationLocation = await locationFromMetadata(session.metadata, req)
    const coveredFee = coveredFeeFromMetadata(session.metadata, amount)
    await req.payload.create({
      collection: 'recurring-donations',
      data: {
        amount,
        ...(coveredFee ? { coveredFee } : {}),
        currency,
        ...party,
        interval: 'month',
        location: await resolveDonationLocation(req, donationLocation),
        processor: STRIPE_PROCESSOR,
        startedAt: new Date().toISOString(),
        status: isRecurringDonationStatus(current.status)
          ? current.status
          : 'active',
        ...(current.canceled_at
          ? { canceledAt: new Date(current.canceled_at * 1000).toISOString() }
          : {}),
        processorReference: subscriptionId,
        ...(isZoneName(session.metadata?.timezone)
          ? { timezone: session.metadata.timezone }
          : {}),
      },
      depth: 0,
      overrideAccess: true,
      req,
    })
    if (party.donor) {
      await linkStripeCustomer({
        customerId,
        payload: req.payload,
        req,
        userId: party.donor,
      })
    }
  }
}

/**
 * Handles a donation's charge with no recurring donation. Where its start was
 * raised in the payments inbox (with no email; a `:currency` key is read too),
 * each later charge is raised too. Otherwise `checkout.session.completed` has
 * not created the recurring donation yet, since Stripe does not order its
 * events, and it throws so Stripe delivers the charge again. It skips another
 * plugin's subscription, and one another app on the Stripe account made.
 */
const raiseOrWait = async (
  invoice: Stripe.Invoice,
  subscriptionId: string,
  req: PayloadRequest,
): Promise<void> => {
  // The subscription's metadata, as the checkout set it, on its invoice.
  const metadata = invoice.parent?.subscription_details?.metadata
  if (metadata?.paymentType !== DONATION_PAYMENT_TYPE) return
  if (getStripeSiteMark(req.payload).madeElsewhere(metadata)) return
  // A start in a code that is not a currency was logged, not raised, and
  // so is each of its charges.
  const currency = resolveTakenCurrency(invoice.currency, req, {
    amount: invoice.amount_paid,
    context: 'raiseOrWait',
    reference: invoice.id ?? null,
  })
  if (!currency) return
  const raised = await req.payload.count({
    collection: INCOMING_PAYMENTS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { source: { equals: 'stripe' } },
        {
          sourceKey: {
            in: [`${subscriptionId}:no-donor`, `${subscriptionId}:currency`],
          },
        },
      ],
    },
  })
  if (raised.totalDocs === 0) {
    // server-string: answered to Stripe, which delivers the event again
    throw new Error(
      `invoice.paid for ${subscriptionId} came before its checkout made the recurring donation`,
    )
  }
  if (invoice.billing_reason === 'subscription_create') return
  await recordIncomingPayments({
    payload: req.payload,
    req,
    rows: [
      {
        amount: invoice.amount_paid,
        currency,
        key: `${invoice.id}:unrecorded`,
        memo: 'A monthly charge through Stripe belongs to a donation whose first payment was raised here and never recorded, so this charge was not recorded and no receipt was sent. Record it by hand, or refund it in Stripe, and set this aside saying which; cancel the subscription in Stripe to stop the charges.',
        method: 'other',
        raw: { subscriptionId },
        receivedAt: new Date().toISOString(),
        reference: invoice.id ?? subscriptionId,
      },
    ],
    source: 'stripe',
  })
}

/**
 * Returns the subscription an invoice bills; `null` for a one-off invoice.
 * The Stripe API version this SDK targets keeps it at
 * `parent.subscription_details.subscription`, not on the invoice itself.
 */
const getSubscriptionId = (invoice: Stripe.Invoice): null | string => {
  const subscription = invoice.parent?.subscription_details?.subscription
  return typeof subscription === 'string' ? subscription : null
}

/**
 * Handles `invoice.paid`: records one charge of a recurring donation, the
 * first included. The donor comes from the recurring donation, since an
 * invoice carries no `client_reference_id`.
 */
const handleInvoicePaid: StripeWebhookHandler = async ({
  event,
  req,
  stripe,
}) => {
  const invoice = event.data.object as Stripe.Invoice
  const subscriptionId = getSubscriptionId(invoice)

  if (!subscriptionId) return // a one-off invoice, not a recurring donation

  const row = await req.payload.findOne({
    collection: 'recurring-donations',
    depth: 0,
    overrideAccess: true,
    req,
    where: { processorReference: { equals: subscriptionId } },
  })

  if (!row) return raiseOrWait(invoice, subscriptionId, req)

  // Each charge is from whoever began the recurring donation: their account
  // as it is now where there is one, else the recurring donation's email.
  const donor = getId(row.donor)
  const linked = donor ? await getAccountParty(req, donor) : null
  const currency = resolveTakenCurrency(invoice.currency, req, {
    amount: invoice.amount_paid,
    context: 'handleInvoicePaid',
    reference: invoice.id ?? null,
  })
  if (!currency) return

  const paidWith = await invoicePaidWith(stripe, invoice)
  await createDonationFromCharge({
    amount: invoice.amount_paid,
    // The fee the donor covers per charge, where this charge is the one they
    // chose; a charge of any other amount has no covered fee on record.
    coveredFee:
      row.coveredFee && invoice.amount_paid === row.amount
        ? row.coveredFee
        : undefined,
    currency,
    processorReference: invoice.id,
    // Every charge is for the recurring donation's location.
    location: getId(row.location),
    paidWith,
    party: {
      ...(linked ? { donor: linked.donor } : {}),
      email: linked?.email || row.email,
      name: linked?.name || row.name,
      preferredLocale: row.preferredLocale,
    },
    paymentId: paidWith.paymentId,
    req,
    // Each charge is dated where the donor donated from when they began it.
    timezone: row.timezone,
  })
}

/**
 * Returns what paid an invoice: its payment intent, from the event's object
 * where Stripe included it, else listed; the charge behind it names the
 * payment method. An invoice with no intent, or one Stripe does not know,
 * gives `other`. Any other failed read throws, and Stripe delivers the event
 * again.
 */
const invoicePaidWith = async (
  stripe: Stripe,
  invoice: Stripe.Invoice,
): Promise<StripePaidWith & { paymentId?: string }> => {
  let payment = invoice.payments?.data[0]?.payment
  if (!payment) {
    const listed = await stripe.invoicePayments
      .list({ invoice: invoice.id, limit: 1 })
      .catch((error: unknown) => {
        if (isStripeResourceMissing(error)) return null
        throw error
      })
    payment = listed?.data[0]?.payment
  }
  const intent = payment?.payment_intent
  const intentId = typeof intent === 'string' ? intent : intent?.id
  return intentId
    ? { ...(await getStripePaidWith(stripe, intentId)), paymentId: intentId }
    : { method: 'other', paidAt: new Date().toISOString() }
}

/**
 * Handles `checkout.session.async_payment_succeeded`, sent when a one-time
 * payment that settles later (a bank debit) clears, and records the donation.
 * A payment that settles at once was recorded on `checkout.session.completed`,
 * and a recurring donation's charges are recorded on `invoice.paid`.
 */
const handleCheckoutSessionAsyncPaymentSucceeded: StripeWebhookHandler =
  async ({ event, req, stripe }) => {
    const session = event.data.object as Stripe.Checkout.Session
    await recordOneTimeDonationFromSession(session, req, stripe)
  }

/**
 * Handles `checkout.session.async_payment_failed`, sent when a one-time bank
 * debit is returned instead of clearing; no donation was recorded for it. The
 * donor is emailed that it did not go through, staff get a payments inbox
 * line, and `notify.failedPayments` is emailed, each once however often
 * Stripe delivers the event. It skips another plugin's session, and another
 * app's on the Stripe account.
 */
const handleCheckoutSessionAsyncPaymentFailed: StripeWebhookHandler = async ({
  event,
  req,
}) => {
  const session = event.data.object as Stripe.Checkout.Session
  if (session.mode !== 'payment') return
  if (getStripeSiteMark(req.payload).madeElsewhere(session.metadata)) return

  req.payload.logger.warn({
    msg: 'donations webhook: a payment method that settles later (a bank debit) failed to clear. No donation was recorded for this session.',
    sessionId: session.id,
  })
  if (!isDonationSession(session)) return

  const party = await getDonorParty(session, req)
  const amount = session.amount_total ?? 0
  const currency = session.currency ?? getDonationOptions(req.payload).currency
  const amountLabel = formatAmount(
    amount,
    currency,
    getFormattingLocale('en', getSiteCountry(req.payload)),
  )
  const reference =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.id
  const failed = `A donation of ${amountLabel} through Stripe failed to clear (a bank debit that was returned)`
  const consequence =
    'the money did not arrive, and no donation was recorded and no receipt sent.'
  const whoWasTold = party
    ? 'The donor was mailed that it did not go through.'
    : 'The session has no email the ledger takes, so nobody was told.'
  const whatToDo = 'Set this aside once dealt with, saying what was done.'
  // One transaction: the mail is queued with the line and sent on its commit.
  const raised = await withTransaction(req, async () => {
    const raised = await recordRefund({
      payload: req.payload,
      refund: {
        amount,
        currency,
        key: `${reference}:failed`,
        memo: `${failed}: ${consequence} ${whoWasTold} ${whatToDo}`,
        method: 'other',
        payer: { email: party?.email, name: party?.name },
        raw: { sessionId: session.id },
        receivedAt: new Date(event.created * 1000).toISOString(),
        reference,
        reverses: [],
      },
      req,
      source: 'stripe',
    })
    if (raised && party) {
      await sendDonationPaymentFailedEmail({
        amount,
        currency,
        ...(await getRecipient(req, party)),
        payload: req.payload,
        req,
      })
    }
    return raised
  })
  if (!raised) return
  // Staff are told once the line stands, in a write of its own: a notice
  // that fails is logged, and undoes neither the line nor the donor's mail.
  await withTransaction(req, async () => {
    const told = await getDonationOptions(req.payload).notify.failedPayments({
      payload: req.payload,
      req,
    })
    await sendDonationPaymentFailedNotice({
      amountLabel,
      currency,
      donor: { email: party?.email, name: party?.name },
      oneTime: {
        begunAt: new Date(session.created * 1000).toISOString(),
        donorTold: Boolean(party),
        inboxId: raised.id,
      },
      payload: req.payload,
      recipients: [...new Set(told.filter(Boolean))],
      reference,
      req,
    })
  }).catch((error: unknown) => {
    req.payload.logger.error({
      err: error,
      msg: 'donations webhook: the notice to staff of a payment that failed was not sent.',
      reference,
    })
  })
}

/**
 * Handles `invoice.payment_failed` for a recurring donation's charge, the
 * first included. Nothing was recorded and there is no money to match, so no
 * payments inbox line is raised. `notify.failedPayments` is emailed on the
 * invoice's first attempt only, once however often Stripe delivers the event;
 * Stripe writes to the donor. An invoice of no recurring donation is skipped.
 */
const handleInvoicePaymentFailed: StripeWebhookHandler = async ({
  event,
  req,
}) => {
  const invoice = event.data.object as Stripe.Invoice
  const subscriptionId = getSubscriptionId(invoice)
  if (!subscriptionId || invoice.attempt_count > 1) return

  const row = await req.payload.findOne({
    collection: 'recurring-donations',
    depth: 0,
    overrideAccess: true,
    req,
    where: { processorReference: { equals: subscriptionId } },
  })
  if (!row) return

  const reference = invoice.id
  // Stripe may deliver the same failure again: the staff are told once.
  const notified = `donation:payment-failed:${reference}`
  if (await req.payload.kv.get(notified)) return
  req.payload.logger.warn({
    msg: 'donations webhook: a charge of a recurring donation failed. No donation was recorded for this invoice.',
    reference,
    subscriptionId,
  })
  // In a write of its own, as a one-time donation's: a notice that fails is
  // logged, and Stripe is answered all the same.
  await withTransaction(req, async () => {
    const told = await getDonationOptions(req.payload).notify.failedPayments({
      payload: req.payload,
      req,
    })
    await sendDonationPaymentFailedNotice({
      amountLabel: formatAmount(
        invoice.amount_due,
        invoice.currency,
        getFormattingLocale('en', getSiteCountry(req.payload)),
      ),
      currency: invoice.currency,
      donor: { email: row.email, name: row.name },
      payload: req.payload,
      recipients: [...new Set(told.filter(Boolean))],
      recurring: {
        failedAt: new Date(event.created * 1000).toISOString(),
        id: row.id,
        nextAttemptAt: invoice.next_payment_attempt
          ? new Date(invoice.next_payment_attempt * 1000).toISOString()
          : null,
      },
      reference,
      req,
    })
    await req.payload.kv.set(notified, true)
  }).catch((error: unknown) => {
    req.payload.logger.error({
      err: error,
      msg: 'donations webhook: the notice to staff of a payment that failed was not sent.',
      reference,
    })
  })
}

/**
 * Returns the event's subscription as Stripe holds it now, where it is a
 * recurring donation's: events arrive late and out of order, so what one
 * carries may be older than what is stored. `null` for another plugin's.
 */
const heldNow = async (
  event: Stripe.Event,
  req: PayloadRequest,
  stripe: Stripe,
): Promise<Awaited<ReturnType<typeof subscriptionNow>> | null> => {
  const { id } = event.data.object as Stripe.Subscription
  const row = await req.payload.findOne({
    collection: 'recurring-donations',
    depth: 0,
    overrideAccess: true,
    req,
    select: {},
    where: { processorReference: { equals: id } },
  })
  return row
    ? subscriptionNow(stripe, id, req, event.data.object as Stripe.Subscription)
    : null
}

/**
 * Returns a subscription as Stripe holds it now. One Stripe says does not
 * exist is taken as `sent`, the event's own, since reading it again will not
 * change that; any other failed read throws, and Stripe delivers again.
 */
const subscriptionNow = async (
  stripe: Stripe,
  id: string,
  req: PayloadRequest,
  sent: Pick<Stripe.Subscription, 'canceled_at' | 'id' | 'status'> &
    Partial<Pick<Stripe.Subscription, 'ended_at'>>,
): Promise<
  Pick<Stripe.Subscription, 'canceled_at' | 'id' | 'status'> &
    Partial<Pick<Stripe.Subscription, 'ended_at'>>
> => {
  try {
    return await stripe.subscriptions.retrieve(id)
  } catch (error) {
    if (!isStripeResourceMissing(error)) throw error
    req.payload.logger.warn({
      msg: 'donations webhook: Stripe does not know the subscription; the recurring donation is written from the event.',
      subscriptionId: id,
    })
    return sent
  }
}

/**
 * Handles `customer.subscription.updated`: keeps a recurring donation's
 * `status` current until it is canceled, and sets `canceledAt` when its
 * cancellation is asked, since Stripe keeps the status until the paid period
 * ends.
 */
const handleSubscriptionUpdated: StripeWebhookHandler = async ({
  event,
  req,
  stripe,
}) => {
  const subscription = await heldNow(event, req, stripe)
  if (!subscription) return

  // Stripe's status type allows any string: a status the select does not
  // hold is logged, and the stored status is left as it is.
  if (!isRecurringDonationStatus(subscription.status)) {
    req.payload.logger.warn({
      msg: 'donations webhook: Stripe reported a subscription status this app does not recognize, leaving the cached status as-is.',
      reportedStatus: subscription.status,
      subscriptionId: subscription.id,
    })
    return
  }

  throwOnBulkErrors(
    await req.payload.update({
      collection: 'recurring-donations',
      data: {
        canceledAt: subscription.canceled_at
          ? new Date(subscription.canceled_at * 1000).toISOString()
          : null,
        status: subscription.status,
      },
      depth: 0,
      overrideAccess: true,
      req,
      // Canceled is final in Stripe: an update delivered late never reopens
      // it.
      where: {
        and: [
          { processorReference: { equals: subscription.id } },
          { status: { not_equals: 'canceled' } },
        ],
      },
    }),
  )
}

/**
 * Handles `customer.subscription.deleted`, Stripe's last event for a
 * subscription: marks the recurring donation canceled, dated when it was
 * canceled, however often the event is delivered.
 */
const handleSubscriptionDeleted: StripeWebhookHandler = async ({
  event,
  req,
  stripe,
}) => {
  const subscription = await heldNow(event, req, stripe)
  if (!subscription) return
  const ended = subscription.canceled_at ?? subscription.ended_at

  throwOnBulkErrors(
    await req.payload.update({
      collection: 'recurring-donations',
      data: {
        canceledAt: ended
          ? new Date(ended * 1000).toISOString()
          : new Date().toISOString(),
        status: 'canceled',
      },
      depth: 0,
      overrideAccess: true,
      req,
      where: { processorReference: { equals: subscription.id } },
    }),
  )
}

/**
 * The Stripe events the plugin handles, registered with the payment plugin's
 * one webhook route, which every plugin's handlers share. Nothing arrives
 * until Stripe can reach the app: a public HTTPS URL and the webhook secret.
 */
export const donationStripeWebhooks: StripeWebhookHandlers = {
  'checkout.session.async_payment_failed':
    handleCheckoutSessionAsyncPaymentFailed,
  'checkout.session.async_payment_succeeded':
    handleCheckoutSessionAsyncPaymentSucceeded,
  'checkout.session.completed': handleCheckoutSessionCompleted,
  'customer.subscription.deleted': handleSubscriptionDeleted,
  'customer.subscription.updated': handleSubscriptionUpdated,
  'invoice.paid': handleInvoicePaid,
  'invoice.payment_failed': handleInvoicePaymentFailed,
}
