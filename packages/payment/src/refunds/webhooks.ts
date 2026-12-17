// server-strings: staff — what a refund row says is read in the admin panel, by those who work the inbox
import type Stripe from 'stripe'

import type { PayloadRequest } from 'payload'

import {
  formatDateTime,
  getFormattingLocale,
  getId,
  getSiteCountry,
  getSiteTimezone,
} from '@pravahaone/shared'

import { getAllocationsByReference, recordRefund } from '../inbox/inbox'
import { formatAmount } from '../lib/format-amount'
import { INCOMING_PAYMENTS_SLUG } from '../slugs'
import { getStripeClient } from '../stripe/client'
import { getPaymentMethod } from '../stripe/get-payment-method'
import type { StripeWebhookHandlers } from '../stripe/webhooks'
import {
  getRefunds,
  type PaymentDispute,
  type RefundableRecord,
  type RefundRegistration,
} from './registry'

/**
 * The inbox's source for what Stripe reports of refunds, and the processor
 * name a plugin's hooks are given.
 */
const STRIPE = 'stripe'

type Found = { record: RefundableRecord; registration: RefundRegistration }

/**
 * The registration of what a person allocated from the inbox: no plugin
 * marks it, so all of it is raised for a person.
 */
const PLACED_BY_HAND: RefundRegistration = {
  find: () => Promise.resolve([]),
  owner: 'payment',
}

/**
 * Returns what else a payment may have been raised in the inbox under, where
 * a plugin could not record it: the invoice it paid, and the subscription
 * whose first invoice that was. A read that fails throws, and Stripe
 * delivers the event again.
 */
const billedUnder = async (
  stripe: Stripe,
  paymentIntent: string,
): Promise<string[]> => {
  const {
    data: [paid],
  } = await stripe.invoicePayments.list({
    expand: ['data.invoice'],
    limit: 1,
    payment: { payment_intent: paymentIntent, type: 'payment_intent' },
  })
  const invoice = paid?.invoice
  if (!invoice || typeof invoice === 'string') return invoice ? [invoice] : []
  if (invoice.deleted) return [invoice.id]
  const subscription = getId(invoice.parent?.subscription_details?.subscription)
  return invoice.billing_reason === 'subscription_create' && subscription
    ? [invoice.id, subscription]
    : [invoice.id]
}

/**
 * Returns every plugin's records the payment paid for, and what a person
 * allocated of it from the inbox where a plugin could not record it all:
 * the payment by its own id, or, where nothing else knows it, by the
 * invoice it paid. A record a plugin found is not named twice.
 */
const getPaymentRecords = async (
  paymentId: string,
  req: PayloadRequest,
  stripe: Stripe,
): Promise<Found[]> => {
  const found: Found[] = []
  for (const registration of getRefunds(req.payload)) {
    for (const record of await registration.find({
      paymentId,
      processor: STRIPE,
      req,
    })) {
      found.push({ record, registration })
    }
  }
  const placed = async (references: readonly string[]) =>
    (
      await getAllocationsByReference({
        payload: req.payload,
        references,
        req,
        source: STRIPE,
      })
    ).map((record) => ({ record, registration: PLACED_BY_HAND }))
  const known = new Set(
    found.map(({ record }) => `${record.collection}:${record.doc}`),
  )
  const direct = (await placed([paymentId])).filter(
    ({ record }) => !known.has(`${record.collection}:${record.doc}`),
  )
  return found.length > 0 || direct.length > 0
    ? [...found, ...direct]
    : placed(await billedUnder(stripe, paymentId))
}

const listed = (
  found: readonly Found[],
  currency: string,
  locale: string,
): string =>
  found
    .map(
      ({ record }) =>
        `${record.label} (${formatAmount(record.amount, currency, locale)})`,
    )
    .join('; ')

const buildReverses = (found: readonly Found[]) =>
  found.map(({ record }) => ({
    amount: record.amount,
    collection: record.collection,
    doc: record.doc,
    label: record.label,
  }))

/** Returns what the records hold of their payment between them. */
const heldBy = (found: readonly Found[]): number =>
  found.reduce((sum, { record }) => sum + record.amount, 0)

/**
 * Returns what a memo says was done: the records marked, `how`, and that any
 * other is a person's to decide.
 */
const done = (
  marked: readonly Found[],
  found: readonly Found[],
  how: string,
): string => {
  if (marked.length === 0)
    return 'Nothing was changed here: decide what stands.'
  const labels = marked.map(({ record }) => record.label).join('; ')
  const restNote =
    marked.length < found.length
      ? ' Nothing else was changed here: decide what stands of the rest.'
      : ''
  return `${how}: ${labels}.${restNote}`
}

/**
 * Returns what a charge took and how much of it was refunded, read from
 * Stripe as the event is handled: an event carries the charge as it was when
 * sent, and arrives late, again and out of order. The refunded amount is
 * its refunds less those that failed or were cancelled, which holds whether
 * or not Stripe takes a failed refund out of the charge's `amount_refunded`.
 */
const chargeNow = async (stripe: Stripe, id: string) => {
  const charge = await stripe.charges.retrieve(id, { expand: ['refunds'] })
  // A charge lists its latest refunds alone.
  const refunds = charge.refunds?.has_more
    ? await stripe.refunds
        .list({ charge: id, limit: 100 })
        .autoPagingToArray({ limit: 10_000 })
    : (charge.refunds?.data ?? [])
  const paid = charge.amount_captured || charge.amount
  const refunded = refunds.reduce(
    (sum, { amount, status }) =>
      status === 'failed' || status === 'canceled' ? sum : sum + amount,
    0,
  )
  return { paid, refunded, whole: charge.refunded && refunded >= paid }
}

/**
 * Has each plugin mark its record by what Stripe holds of the charge now,
 * where what was refunded of the record is certain: all of the payment was
 * refunded, which every record it paid for shares in full, recorded yet or
 * not; or the payment paid for these records and nothing else, and none of
 * it was refunded, or it was one record's alone. A part of a payment two
 * records shared is a person's to place: nothing says whose it was. Returns
 * the records marked, and whether the payment was these records'.
 */
const settleRefunds = async (
  req: PayloadRequest,
  stripe: Stripe,
  charge: string,
  paymentIntent: string,
  found: readonly Found[],
) => {
  const { paid, refunded, whole } = await chargeNow(stripe, charge)
  const theirs = heldBy(found) === paid
  const hook = whole ? 'markRefunded' : 'markPartRefunded'
  const marked =
    whole || (theirs && (refunded === 0 || found.length === 1))
      ? found.filter(({ registration }) => registration[hook])
      : []
  for (const { record, registration } of marked) {
    await registration[hook]!({
      paymentId: paymentIntent,
      processor: STRIPE,
      record,
      refunded,
      req,
    })
  }
  return { marked, theirs }
}

/**
 * Handles `charge.refunded`, sent for a whole refund and for each part of
 * one. Each record whose plugin marks its own refunds is marked by that
 * plugin, by the charge as Stripe holds it now, where what was refunded of
 * it is certain (`settleRefunds`). A whole refund of a payment whose every
 * record was marked needs no person; anything else is raised in the inbox,
 * naming what the payment paid for and what was marked, and the inbox
 * document tells of the refund the event was sent for. A payment no plugin
 * recognizes, and no person allocated from the inbox, is not the app's.
 */
const handleChargeRefunded: StripeWebhookHandlers[string] = async ({
  event,
  req,
  stripe,
}) => {
  const charge = event.data.object as Stripe.Charge
  const paymentIntent = getId(charge.payment_intent)
  if (!paymentIntent) return
  const found = await getPaymentRecords(paymentIntent, req, stripe)
  if (found.length === 0) return
  const before =
    (event.data.previous_attributes as Partial<Stripe.Charge> | undefined)
      ?.amount_refunded ?? 0
  await applyRefund({
    amount: charge.amount_refunded - before || charge.amount_refunded,
    charge,
    found,
    paymentIntent,
    receivedAt: new Date(event.created * 1000).toISOString(),
    req,
    stripe,
  })
}

/**
 * Applies a refund of `amount` to the records a charge paid for: marks them
 * or raises the refund in the inbox.
 */
const applyRefund = async ({
  amount,
  charge,
  found,
  paymentIntent,
  receivedAt,
  req,
  stripe,
}: {
  amount: number
  charge: Stripe.Charge
  found: readonly Found[]
  paymentIntent: string
  receivedAt: string
  req: PayloadRequest
  stripe: Stripe
}): Promise<void> => {
  const locale = getFormattingLocale('en', getSiteCountry(req.payload))

  const { marked, theirs } = await settleRefunds(
    req,
    stripe,
    charge.id,
    paymentIntent,
    found,
  )
  if (
    charge.refunded &&
    theirs &&
    found.every(({ registration }) => registration.markRefunded)
  ) {
    return
  }

  const paid = charge.amount_captured || charge.amount
  const currency = charge.currency
  const what = listed(found, currency, locale)
  const memo = `${charge.refunded ? `The whole payment of ${formatAmount(paid, currency, locale)} was refunded through Stripe` : `${formatAmount(amount, currency, locale)} of a payment of ${formatAmount(paid, currency, locale)} was refunded through Stripe (${formatAmount(charge.amount_refunded, currency, locale)} so far)`}. It paid for: ${what}. ${done(marked, found, 'What went back is recorded on')} Set this aside saying what the refund was for.`
  await recordRefund({
    payload: req.payload,
    refund: {
      amount,
      currency,
      key: `${charge.id}:${charge.amount_refunded}`,
      memo,
      method: getPaymentMethod(charge.payment_method_details?.type),
      payer: {
        email: charge.billing_details?.email,
        name: charge.billing_details?.name,
      },
      raw: {
        amount: charge.amount,
        amountRefunded: charge.amount_refunded,
        charge: charge.id,
        paymentIntent,
        refunded: charge.refunded,
      },
      receivedAt,
      reference: paymentIntent,
      reverses: buildReverses(found),
    },
    req,
    source: STRIPE,
  })
}

/**
 * Handles `refund.failed`: the bank sent the money back to the
 * organization. A record is marked by the charge as Stripe holds it now,
 * which no longer counts the failed refund, where what is still refunded of
 * it is certain; the failure is raised in the inbox either way, since
 * whoever was told of the refund must now be told otherwise.
 */
const handleRefundFailed: StripeWebhookHandlers[string] = async ({
  event,
  req,
  stripe,
}) => {
  const refund = event.data.object as Stripe.Refund
  const paymentIntent = getId(refund.payment_intent)
  if (!paymentIntent) return
  const found = await getPaymentRecords(paymentIntent, req, stripe)
  if (found.length === 0) return
  const locale = getFormattingLocale('en', getSiteCountry(req.payload))

  const charge = getId(refund.charge)
  const marked = charge
    ? (await settleRefunds(req, stripe, charge, paymentIntent, found)).marked
    : []
  const currency = refund.currency
  await recordRefund({
    payload: req.payload,
    refund: {
      amount: refund.amount,
      currency,
      key: `${refund.id}:failed`,
      memo: `A refund of ${formatAmount(refund.amount, currency, locale)} failed${refund.failure_reason ? ` (${refund.failure_reason})` : ''}, and the money is back with the organization. The payment paid for: ${listed(found, currency, locale)}. ${done(marked, found, 'This refund no longer counts as gone back on')} Whoever was told of the refund needs telling that it did not go through. Set this aside saying what was done.`,
      method: 'other',
      raw: {
        failureReason: refund.failure_reason ?? null,
        paymentIntent,
        refund: refund.id,
      },
      receivedAt: new Date(event.created * 1000).toISOString(),
      reference: paymentIntent,
      reverses: buildReverses(found),
    },
    req,
    source: STRIPE,
  })
}

/**
 * Returns whether a dispute's status is one under which no money has left:
 * an inquiry (`warning_…`), or one prevented from becoming a chargeback.
 */
const isMoneyKept = (status: string): boolean =>
  status.startsWith('warning_') || status === 'prevented'

/** Returns a Stripe dispute as a plugin's hooks are given it. */
const buildPaymentDispute = (dispute: Stripe.Dispute): PaymentDispute => {
  const due = dispute.evidence_details?.due_by
  return {
    amount: dispute.amount,
    currency: dispute.currency,
    ...(due ? { dueBy: new Date(due * 1000).toISOString() } : {}),
    id: dispute.id,
    reason: dispute.reason,
  }
}

/** Returns a dispute as a memo opens with it. */
const formatDisputedAmount = (
  dispute: Stripe.Dispute,
  locale: string,
): string =>
  `${formatAmount(dispute.amount, dispute.currency, locale)} of a payment (${dispute.reason.replaceAll('_', ' ')})`

/**
 * Raises a dispute's step in the inbox, and has each plugin tell its own
 * staff of one that opened or settled. The inbox document's key is the
 * dispute and the step, unique in the inbox, and only the delivery that
 * wrote the document tells: an event delivered again, or the second of two
 * events for one step, finds the document and tells nobody.
 */
const raiseDispute = async (
  { receivedAt, req }: { receivedAt: string; req: PayloadRequest },
  dispute: Stripe.Dispute,
  found: readonly Found[],
  step: 'created' | 'inquiry' | 'lost' | 'won',
  memo: string,
): Promise<void> => {
  const paymentIntent = getId(dispute.payment_intent)!
  const raised = await recordRefund({
    payload: req.payload,
    refund: {
      amount: dispute.amount,
      currency: dispute.currency,
      key: `${dispute.id}:${step}`,
      memo,
      method: getPaymentMethod(dispute.payment_method_details?.type),
      raw: {
        charge: getId(dispute.charge) ?? null,
        dispute: dispute.id,
        paymentIntent,
        reason: dispute.reason,
        status: dispute.status,
      },
      receivedAt,
      reference: paymentIntent,
      reverses: buildReverses(found),
    },
    req,
    source: STRIPE,
  })
  if (!raised || step === 'inquiry') return
  for (const { record, registration } of found) {
    await registration.tellOfDispute?.({
      dispute: buildPaymentDispute(dispute),
      inbox: raised.id,
      paymentId: paymentIntent,
      processor: STRIPE,
      record,
      req,
      step,
    })
  }
}

/**
 * Handles every event of a dispute: the payer's bank disputed a payment, or
 * the dispute settled. Which it is is read from the dispute as Stripe holds
 * it when the event is handled, never from the event or from money having
 * moved: events arrive late, again and out of order, and Stripe reinstates
 * the part already refunded of a dispute that is lost.
 *
 * An inquiry takes no money: it is raised when it opens, with nothing
 * changed. A dispute proper (a chargeback) holds the amount until it is
 * won: every record the payment paid for, whose plugin marks its own, is
 * marked disputed whatever amount the bank named, stays so when the dispute
 * is lost, and has the mark taken back when it is won, also when a lost
 * dispute is later won. Each of opened, lost and won is raised once, naming
 * what the payment paid for and what was marked.
 */
const handleDispute: StripeWebhookHandlers[string] = async ({
  event,
  req,
  stripe,
}) => {
  const sent = event.data.object as Stripe.Dispute
  const paymentIntent = getId(sent.payment_intent)
  if (!paymentIntent) return
  const found = await getPaymentRecords(paymentIntent, req, stripe)
  if (found.length === 0) return
  await applyDispute({
    dispute: await stripe.disputes.retrieve(sent.id),
    found,
    opened: event.type === 'charge.dispute.created',
    receivedAt: new Date(event.created * 1000).toISOString(),
    req,
  })
}

/**
 * Applies a dispute as Stripe holds it now to the records its payment paid
 * for. An inquiry is raised only where `opened`, the dispute's first event.
 */
const applyDispute = async ({
  dispute,
  found,
  opened,
  receivedAt,
  req,
}: {
  dispute: Stripe.Dispute
  found: readonly Found[]
  opened: boolean
  receivedAt: string
  req: PayloadRequest
}): Promise<void> => {
  const args = { receivedAt, req }
  const paymentIntent = getId(dispute.payment_intent)!
  const locale = getFormattingLocale('en', getSiteCountry(req.payload))
  const due = dispute.evidence_details?.due_by
  // Staff answer by the app's time zone: the time, with its zone named,
  // keeps a deadline late in the evening from reading as the next day.
  const by = due
    ? ` by ${formatDateTime(new Date(due * 1000).toISOString(), locale, getSiteTimezone(req.payload))}`
    : ''
  const what = listed(found, dispute.currency, locale)

  if (isMoneyKept(dispute.status)) {
    if (!opened) return
    await raiseDispute(
      args,
      dispute,
      found,
      'inquiry',
      `The payer's bank asked about ${formatDisputedAmount(dispute, locale)}: an inquiry, which takes no money unless it becomes a dispute. It paid for: ${what}. Nothing was changed here: answer it in Stripe's dashboard${by}, and set this aside saying what was done.`,
    )
    return
  }

  const step =
    dispute.status === 'won'
      ? 'won'
      : dispute.status === 'lost'
        ? 'lost'
        : 'created'
  const hook = step === 'won' ? 'unmarkDisputed' : 'markDisputed'
  const marked = found.filter(({ registration }) => registration[hook])
  for (const { record, registration } of marked) {
    await registration[hook]!({
      amount: dispute.amount,
      paymentId: paymentIntent,
      processor: STRIPE,
      reason: dispute.reason,
      record,
      req,
    })
  }
  const settled = `The dispute of ${formatDisputedAmount(dispute, locale)} was ${step}`
  const other =
    marked.length === 0 || dispute.amount === heldBy(found)
      ? ''
      : ' The bank disputed another amount than the payment: look at what is left of each.'
  await raiseDispute(
    args,
    dispute,
    found,
    step,
    `${
      {
        created: `The payer's bank disputed ${formatDisputedAmount(dispute, locale)}, and Stripe has taken it back until the dispute is settled${by ? `; evidence is due in Stripe's dashboard${by}` : ''}. It paid for: ${what}. ${done(marked, found, 'Marked disputed, and standing for nothing until the dispute is won')}${other}`,
        lost: `${settled}, and the money stays with the payer's bank. It paid for: ${what}. ${done(marked, found, 'Still marked disputed, and standing for nothing')}`,
        won: `${settled}, and the money is back with the organization. It paid for: ${what}. ${done(marked, found, 'Not marked disputed, and standing as before the dispute')}`,
      }[step]
    } Set this aside saying what was done.`,
  )
}

/**
 * Returns how much of a charge the inbox's refunds already hold: the running
 * total the last of them was raised at, which its key ends with.
 */
const getRaisedRefundTotal = async (
  req: PayloadRequest,
  chargeId: string,
  paymentIntent: string,
): Promise<number> => {
  const { docs } = await req.payload.find({
    collection: INCOMING_PAYMENTS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { sourceKey: true },
    where: {
      and: [
        { kind: { equals: 'refund' } },
        { reference: { equals: paymentIntent } },
        { source: { equals: STRIPE } },
      ],
    },
  })
  const prefix = `${chargeId}:`
  return Math.max(
    0,
    ...docs.map(({ sourceKey }) =>
      typeof sourceKey === 'string' && sourceKey.startsWith(prefix)
        ? Number(sourceKey.slice(prefix.length)) || 0
        : 0,
    ),
  )
}

/**
 * Applies what the processor holds now of a payment's refunds and disputes
 * to the records it paid for: whole or part refunded, disputed, as the
 * events would have. A plugin calls it in the write that records a
 * payment, since a refund or dispute event that came first found no record,
 * changed nothing, and is not sent again. Run again, it marks what is
 * already marked and raises nothing twice in the inbox. A read that fails
 * throws, so the caller's write fails with it.
 */
export const applyRefundsAndDisputes = async ({
  paymentId,
  processor,
  req,
}: {
  /** The processor's id of the payment, such as Stripe's payment intent. */
  paymentId: string
  processor: string
  req: PayloadRequest
}): Promise<void> => {
  if (processor !== STRIPE) return
  const stripe = getStripeClient(req.payload)
  const { latest_charge: charge } = await stripe.paymentIntents.retrieve(
    paymentId,
    { expand: ['latest_charge'] },
  )
  if (!charge || typeof charge === 'string') return
  if (!charge.amount_refunded && !charge.disputed) return
  const found = await getPaymentRecords(paymentId, req, stripe)
  if (found.length === 0) return
  const receivedAt = new Date().toISOString()
  if (charge.amount_refunded) {
    // What went back since the last refund the inbox holds, as the event for
    // it would say; all of it where the inbox holds none.
    const raised = await getRaisedRefundTotal(req, charge.id, paymentId)
    await applyRefund({
      amount: charge.amount_refunded - raised || charge.amount_refunded,
      charge,
      found,
      paymentIntent: paymentId,
      receivedAt,
      req,
      stripe,
    })
  }
  if (!charge.disputed) return
  const { data: disputes } = await stripe.disputes.list({
    charge: charge.id,
    limit: 100,
  })
  for (const dispute of disputes) {
    await applyDispute({ dispute, found, opened: true, receivedAt, req })
  }
}

/**
 * The Stripe events the plugin handles: the refunds and disputes of every
 * plugin's payments.
 */
export const REFUND_STRIPE_WEBHOOKS: StripeWebhookHandlers = {
  'charge.dispute.closed': handleDispute,
  'charge.dispute.created': handleDispute,
  'charge.dispute.funds_reinstated': handleDispute,
  'charge.dispute.funds_withdrawn': handleDispute,
  'charge.refunded': handleChargeRefunded,
  'refund.failed': handleRefundFailed,
}
