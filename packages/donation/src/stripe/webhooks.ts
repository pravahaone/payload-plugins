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
  adoptStripeCustomer,
  stripePaidWith,
  stripeResourceMissing,
  stripeSiteMark,
  type StripePaidWith,
  type StripeWebhookHandler,
  type StripeWebhookHandlers,
} from '@pravahaone/payload-payment/stripe'
import {
  formattingLocale,
  idOf,
  isZoneName,
  siteCountryOf,
} from '@pravahaone/shared'
import { withTransaction, throwOnBulkErrors } from '@pravahaone/shared/payload'

import { donationLocationOrMain } from '../collections/donation-location'
import { accountParty } from '../collections/donation-party'
import {
  sendDonationPaymentFailedEmail,
  sendDonationPaymentFailedNotice,
} from '../email/payment-failed'
import { isCurrencyCode } from '../lib/currency'
import { isRecurringDonationStatus } from '../lib/recurring-status'
import { donationOptions } from '../options'
import { sendReceiptNow } from '../server/receipt-now'
import { recipientOf } from '../server/recipient'
import { LOCATIONS_SLUG } from '../slugs'
import type { Donation } from '../types'
import type { Location } from '../types.fallback'

const STRIPE_PROCESSOR = 'stripe' as const

/**
 * What a donation's checkout session says it is, in `metadata.paymentType`
 * (`endpoints/create-checkout.ts`). The site's one webhook route runs
 * every module's handler for an event, and another module's checkout
 * carries the same signed-in payer (a booking's does), so a session is a
 * gift only when it says so.
 */
export const DONATION_PAYMENT_TYPE = 'donation'

const isDonationSession = (session: Stripe.Checkout.Session): boolean =>
  session.metadata?.paymentType === DONATION_PAYMENT_TYPE

/**
 * A gift another module's checkout put beside its own price, as its own
 * line (a booking's, in the reservation module): the metadata's
 * `giftAmount`, a whole amount below the session's total, `giftFor`, what
 * it came with, and `giftForValue`, what that is estimated to be worth
 * where the module knows. Of that session, only the gift is a donation.
 */
const giftOf = (
  session: Stripe.Checkout.Session,
): null | { amount: number; givenWith?: string; givenWithValue?: number } => {
  const amount = Number(session.metadata?.giftAmount)
  if (!Number.isInteger(amount) || amount <= 0) return null
  if (amount >= (session.amount_total ?? 0)) return null
  const value = Number(session.metadata?.giftForValue)
  return {
    amount,
    givenWith: session.metadata?.giftFor || undefined,
    givenWithValue: Number.isInteger(value) && value > 0 ? value : undefined,
  }
}

/**
 * The currency a charge was taken in (the plugin's where Stripe names
 * none), when it is a currency at all; else nothing, and the charge is
 * logged as an error for a person to refund or record by hand. A donation
 * is kept in the currency it was paid in, whatever the plugin's. A code
 * that is not a currency cannot be raised in the payments inbox either,
 * whose currency field takes the same codes. Stripe is answered all the
 * same, since delivering the event again cannot change its currency.
 */
function takenCurrencyOf(
  raw: string | null | undefined,
  req: PayloadRequest,
  charge: { amount: number; context: string; reference: null | string },
): CurrencyCode | null {
  const lowered = (raw ?? donationOptions(req.payload).currency).toLowerCase()
  if (isCurrencyCode(lowered)) return lowered
  req.payload.logger.error({
    ...charge,
    msg: 'donations webhook: a charge in a code that is not a currency was neither recorded nor receipted; refund it in Stripe, or record it by hand.',
    reportedCurrency: raw,
  })
  return null
}

/** Who a gift is from, as its row records it. */
type GiftParty = {
  donor?: string
  email: string
  name?: null | string
  preferredLocale?: null | string
}

/**
 * Who a session's gift is from: the account behind its
 * `client_reference_id`, which the checkout sets to the account's
 * `publicId` where the site's accounts carry one (a real id never leaves
 * the system), else the account whose Stripe customer it names,
 * which a signed-in checkout always sets; and the address and name either
 * way: the account's, else what the donor gave Stripe's page. `null` where
 * there is no address the ledger takes.
 */
async function partyOf(
  session: Stripe.Checkout.Session,
  req: PayloadRequest,
): Promise<GiftParty | null> {
  const where: undefined | Where = session.client_reference_id
    ? { publicId: { equals: session.client_reference_id } }
    : typeof session.customer === 'string'
      ? { stripeCustomerId: { equals: session.customer } }
      : undefined
  const matches = where
    ? (
        await req.payload.find({
          collection: donationOptions(req.payload).slugs.users,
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
  // A monthly gift's by its subscription, which its later charges name.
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
  await recordIncomingPayments({
    payload: req.payload,
    req,
    rows: [
      {
        amount,
        currency: session.currency ?? '',
        key: `${reference}:no-donor`,
        memo: `A gift through Stripe with no email the ledger takes: no donation was recorded and no receipt sent. Record it by hand, or refund it in Stripe, and set this aside saying which.${subscription ? ' It is monthly: Stripe keeps charging until the subscription is cancelled there, and each charge is raised here.' : ''}`,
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
  if (!slug || !donationOptions(req.payload).places) return undefined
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
 * What the donor added to cover the processor's fee, as the checkout put it
 * in the metadata; nothing where it is not a whole amount below the charge.
 */
const coveredFeeFromMetadata = (
  metadata: null | Stripe.Metadata | undefined,
  charge: number,
): number | undefined => {
  const fee = Number(metadata?.coveredFee)
  return Number.isInteger(fee) && fee > 0 && fee < charge ? fee : undefined
}

/**
 * Creates the `donations` row for a completed Stripe charge (a one-time
 * checkout, or one recurring billing-cycle invoice), and sends its
 * receipt immediately. `sendReceiptEndpoint`'s own header comment
 * already anticipates this: a webhook-created row is the one case that
 * does NOT wait for staff to press "send receipt."
 *
 * One transaction holds the row, what already went back of the charge (a
 * refund or dispute whose own event came before the row, found nothing and
 * will not come again) and the receipt, which messaging queues with the
 * row: a gift that no longer stands is not receipted, and a failure
 * anywhere leaves nothing for Stripe's retry to skip.
 *
 * Idempotent by `processorReference`: Stripe can redeliver the same
 * webhook event, and this must not double-count a donation or double-send a
 * receipt.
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
  timeZone,
}: {
  amount: number
  /** Of the amount, what the donor added to cover the processor's fee. */
  coveredFee?: number
  currency: CurrencyCode
  /** The processor's id for the charge: the payment intent, or a month's invoice. */
  processorReference: string
  /** What the gift came with, when it was a line in another payment. */
  givenWith?: string
  /** What that is estimated to be worth, where the other module said. */
  givenWithValue?: number
  /** The location the donation is for; none is the main location's (the ledger's default). */
  location?: Location['id'] | null
  /**
   * What paid and when, read from the charge: the payment plugin's method and
   * the processor's name for it.
   */
  paidWith: Pick<
    StripePaidWith,
    'amountRefunded' | 'disputed' | 'method' | 'paidAt' | 'processorMethod'
  >
  party: GiftParty
  /** The processor's id of the payment, which its refunds and disputes name. */
  paymentId?: string
  req: PayloadRequest
  /** Where the donor donated from, as their browser said at checkout; none is the location's. */
  timeZone?: null | string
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
    const where = await donationLocationOrMain(req, location)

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
        ...(timeZone ? { timeZone } : {}),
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
 * Records a one-time (`mode: 'payment'`) donation from a Checkout
 * Session, shared between `checkout.session.completed` and
 * `checkout.session.async_payment_succeeded` (see the comments on each
 * below for why both are needed): the two events that can carry a
 * `payment_status: 'paid'` session for a one-time donation. Reacts to the
 * sessions donations itself started (`isDonationSession`), recording the
 * whole charge, and to another module's session that carries a gift
 * beside its price (`giftOf`), recording the gift alone; any other
 * session, a booking's or an order's, is quietly ignored rather than
 * receipted as a gift, and so is one another site sharing the Stripe
 * account made (`stripeSiteMark`). Who donated is `partyOf` the session above.
 * `createDonationFromCharge` is idempotent by `processorReference`, so it's
 * harmless if Stripe ever delivers both events for the same session
 * (shouldn't happen for a synchronous method like card/Link, but costs
 * nothing to be safe about for an async one like ACH).
 */
async function recordOneTimeDonationFromSession(
  session: Stripe.Checkout.Session,
  req: PayloadRequest,
  stripe: Stripe,
): Promise<void> {
  if (session.mode !== 'payment') return
  if (stripeSiteMark(req.payload).madeElsewhere(session.metadata)) return
  const gift = isDonationSession(session) ? null : giftOf(session)
  if (!isDonationSession(session) && !gift) return

  if (!session.payment_intent || typeof session.payment_intent !== 'string')
    return
  if (session.payment_status !== 'paid') return

  const amount = gift?.amount ?? session.amount_total ?? 0
  const party = await partyOf(session, req)
  if (!party) return raiseUnaddressed(session, amount, req)

  const currency = takenCurrencyOf(session.currency, req, {
    amount,
    context: 'recordOneTimeDonationFromSession',
    reference: session.payment_intent,
  })
  if (!currency) return
  await createDonationFromCharge({
    amount,
    coveredFee: gift
      ? undefined
      : coveredFeeFromMetadata(session.metadata, amount),
    currency,
    processorReference: session.payment_intent,
    givenWith: gift?.givenWith,
    givenWithValue: gift?.givenWithValue,
    location: await locationFromMetadata(session.metadata, req),
    paidWith: await stripePaidWith(stripe, session.payment_intent),
    party,
    paymentId: session.payment_intent,
    req,
    timeZone: session.metadata?.timeZone,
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
    !stripeSiteMark(req.payload).madeElsewhere(session.metadata)
  ) {
    const party = await partyOf(session, req)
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
    const currency = takenCurrencyOf(session.currency, req, {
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
        location: await donationLocationOrMain(req, donationLocation),
        processor: STRIPE_PROCESSOR,
        startedAt: new Date().toISOString(),
        status: isRecurringDonationStatus(current.status)
          ? current.status
          : 'active',
        ...(current.canceled_at
          ? { canceledAt: new Date(current.canceled_at * 1000).toISOString() }
          : {}),
        processorReference: subscriptionId,
        ...(isZoneName(session.metadata?.timeZone)
          ? { timeZone: session.metadata.timeZone }
          : {}),
      },
      depth: 0,
      overrideAccess: true,
      req,
    })
    if (party.donor) {
      await adoptStripeCustomer({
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
  if (stripeSiteMark(req.payload).madeElsewhere(metadata)) return
  // A start in a code that is not a currency was logged, not raised, and
  // so is each of its charges.
  const currency = takenCurrencyOf(invoice.currency, req, {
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
        memo: 'A monthly charge through Stripe for a gift whose start is raised here and was never recorded: no donation was recorded and no receipt sent. Record it by hand, or refund it in Stripe, and set this aside saying which; cancel the subscription in Stripe to stop the charges.',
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
 * The subscription an invoice bills; none for a one-off invoice. Stripe's
 * types carry no flat `Invoice.subscription` field: as of the API version
 * this SDK targets it lives at `parent.subscription_details.subscription`,
 * which supports an invoice covering more than one subscription.
 */
const subscriptionOf = (invoice: Stripe.Invoice): null | string => {
  const subscription = invoice.parent?.subscription_details?.subscription
  return typeof subscription === 'string' ? subscription : null
}

/**
 * `invoice.paid`: one recurring billing-cycle CHARGE, including the
 * subscription's first payment. Matched to its donor via the
 * `recurring-donations` row `handleCheckoutSessionCompleted` already
 * created, not via `client_reference_id` (invoices don't carry it).
 */
const handleInvoicePaid: StripeWebhookHandler = async ({
  event,
  req,
  stripe,
}) => {
  const invoice = event.data.object as Stripe.Invoice
  const subscriptionId = subscriptionOf(invoice)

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
  const donor = idOf(row.donor)
  const linked = donor ? await accountParty(req, donor) : null
  const currency = takenCurrencyOf(invoice.currency, req, {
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
    location: idOf(row.location),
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
    timeZone: row.timeZone,
  })
}

/**
 * What paid an invoice: its payment's intent, on the event's object where
 * Stripe included it, else listed; the charge behind it names the
 * instrument. An invoice with no intent (none should be), or one Stripe
 * does not know, is `other`. A read that fails otherwise throws, and
 * Stripe delivers the event again.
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
        if (stripeResourceMissing(error)) return null
        throw error
      })
    payment = listed?.data[0]?.payment
  }
  const intent = payment?.payment_intent
  const intentId = typeof intent === 'string' ? intent : intent?.id
  return intentId
    ? { ...(await stripePaidWith(stripe, intentId)), paymentId: intentId }
    : { method: 'other', paidAt: new Date().toISOString() }
}

/**
 * `checkout.session.async_payment_succeeded`: the event Stripe sends
 * when a method that settles later (a bank debit) finally clears, for a
 * one-time (`mode: 'payment'`) session that was `payment_status: 'unpaid'`
 * when `checkout.session.completed` fired. A method that settles at once
 * never triggers it: `handleCheckoutSessionCompleted` already recorded
 * those. Recurring donations don't need this either (`handleInvoicePaid`
 * covers a slow-clearing first payment already); the `mode !== 'payment'`
 * guard inside the shared helper is what keeps this handler a no-op for
 * those.
 */
const handleCheckoutSessionAsyncPaymentSucceeded: StripeWebhookHandler =
  async ({ event, req, stripe }) => {
    const session = event.data.object as Stripe.Checkout.Session
    await recordOneTimeDonationFromSession(session, req, stripe)
  }

/**
 * `checkout.session.async_payment_failed`: the delayed-method
 * counterpart above, for when the bank debit is later declined/returned
 * instead of clearing. Nothing is ever recorded for such a session (its
 * `checkout.session.completed` no-ops on `payment_status !== 'paid'`),
 * so there's no donation row to roll back. The donor, who was told the
 * gift was on its way, is mailed that it did not go through; staff get a
 * line in the payments inbox that is never allocated, and whom the site's
 * `notify.failedPayments` names are mailed where it is; each once, however
 * often Stripe delivers the event. Another module's session is its own to
 * tell of, and another site's on a shared Stripe account its own.
 */
const handleCheckoutSessionAsyncPaymentFailed: StripeWebhookHandler = async ({
  event,
  req,
}) => {
  const session = event.data.object as Stripe.Checkout.Session
  if (session.mode !== 'payment') return
  if (stripeSiteMark(req.payload).madeElsewhere(session.metadata)) return

  req.payload.logger.warn({
    msg: 'donations webhook: a payment method that settles later (a bank debit) failed to clear. No donation was recorded for this session.',
    sessionId: session.id,
  })
  if (!isDonationSession(session)) return

  const party = await partyOf(session, req)
  const amount = session.amount_total ?? 0
  const currency = session.currency ?? donationOptions(req.payload).currency
  const amountLabel = formatAmount(
    amount,
    currency,
    formattingLocale('en', siteCountryOf(req.payload)),
  )
  const reference =
    typeof session.payment_intent === 'string'
      ? session.payment_intent
      : session.id
  // One transaction: the mail is queued with the line and sent on its commit.
  const raised = await withTransaction(req, async () => {
    const raised = await recordRefund({
      payload: req.payload,
      refund: {
        amount,
        currency,
        key: `${reference}:failed`,
        memo: `A gift of ${amountLabel} through Stripe failed to clear (a bank debit that was returned): the money did not arrive, and no donation was recorded and no receipt sent. ${party ? 'The donor was mailed that it did not go through.' : 'The session has no email the ledger takes, so nobody was told.'} Set this aside once dealt with, saying what was done.`,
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
        ...(await recipientOf(req, party)),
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
    const told = await donationOptions(req.payload).notify.failedPayments({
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
  const subscriptionId = subscriptionOf(invoice)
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
  // In a write of its own, as a one-time gift's: a notice that fails is
  // logged, and Stripe is answered all the same.
  await withTransaction(req, async () => {
    const told = await donationOptions(req.payload).notify.failedPayments({
      payload: req.payload,
      req,
    })
    await sendDonationPaymentFailedNotice({
      amountLabel: formatAmount(
        invoice.amount_due,
        invoice.currency,
        formattingLocale('en', siteCountryOf(req.payload)),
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
 * The subscription as Stripe holds it now, where a recurring donation is
 * its: events arrive late and out of order, so what one carries may be
 * older than what the row already says. Another module's is not read.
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
 * A subscription as Stripe holds it now. One Stripe says does not exist
 * is taken as `sent` says, the event's own, since reading it again will
 * not change; any other failed read throws, and Stripe delivers again.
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
    if (!stripeResourceMissing(error)) throw error
    req.payload.logger.warn({
      msg: 'donations webhook: Stripe does not know the subscription; the recurring donation is written from the event.',
      subscriptionId: id,
    })
    return sent
  }
}

/**
 * Keeps the cached `status` on the pointer row current, until it is
 * canceled, and the day its cancelling was asked: Stripe leaves the status
 * as it is until the period paid for runs out.
 */
const handleSubscriptionUpdated: StripeWebhookHandler = async ({
  event,
  req,
  stripe,
}) => {
  const subscription = await heldNow(event, req, stripe)
  if (!subscription) return

  // Stripe's own `Subscription.Status` type is these same 8 values plus an
  // open-ended escape hatch for a status it might add later, if that ever
  // happens, leave the cached status alone (rather than writing something
  // Payload's strict `select` field would reject, or guessing a fallback
  // that could misrepresent the subscription's real state) and log it so
  // it doesn't vanish silently.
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
