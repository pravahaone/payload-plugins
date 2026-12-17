// server-strings: staff — the payments inbox is worked from the admin panel, by those who may work it
import {
  APIError,
  type DataFromCollectionSlug,
  type Payload,
  type PayloadRequest,
  type Where,
} from 'payload'

import {
  getFormattingLocale,
  getId,
  normalizeEmail,
  getSiteCountry,
  getSiteTimezone,
} from '@pravahaone/shared'
import { lockRow, withTransaction } from '@pravahaone/shared/payload'
import { getDayInZone } from '@pravahaone/shared/zones'

import { buildPayerIdentity } from '../lib/bank-csv'
import type { CurrencyCode } from '../lib/currencies'
import { formatAmount } from '../lib/format-amount'
import type { PaymentMethod } from '../lib/payment-methods'
import { isReportMethod, getReferenceKey } from '../lib/report-details'
import { getPaymentOptions } from '../options'
import {
  allocateForReport,
  getReport,
  findReportTarget,
  settleReport,
} from '../reports/reports'
import {
  INCOMING_PAYMENTS_SLUG,
  PAYER_PAIRINGS_SLUG,
  PAYMENT_REPORTS_SLUG,
} from '../slugs'
import {
  getAllocationTargets,
  type AllocationCandidate,
  type AllocationPart,
  type AllocationTarget,
  type IncomingPaymentRow,
  type ReportedPayment,
} from './registry'

/**
 * The one rule that allocates with no person: the bank's own record of the
 * payment carries the number a member reported, nothing else claims it, and
 * it pays no more than is owing.
 */
const REPORTED_REFERENCE_RULE = 'reported-reference' as const

/** A payment as a source hands it to the inbox. */
export type IncomingPaymentInput = {
  /** In the smallest unit of `currency`. */
  amount: number
  currency: string
  fee?: null | number
  /** What the source keys the payment by; unique within the source. */
  key: string
  memo?: null | string
  method: PaymentMethod
  payer?: {
    email?: null | string
    /** Something steadier than the name, where the source has it. */
    handle?: null | string
    name?: null | string
  }
  /** The payment as the source gave it, for the person who has to read it. */
  raw?: null | Record<string, unknown>
  receivedAt: string
  reference?: null | string
}

/** A refund as the processor reports it, raised for a person. */
export type RefundInput = {
  /** In the smallest unit of `currency`: what this refund sent back. */
  amount: number
  currency: string
  /** What the source keys the refund by; unique within the source. */
  key: string
  /** What happened and what is left to do, for the person who reads it. */
  memo: string
  method: PaymentMethod
  payer?: { email?: null | string; name?: null | string }
  raw?: null | Record<string, unknown>
  receivedAt: string
  reference?: null | string
  /** The records the refunded payment paid for. */
  reverses: readonly {
    amount: number
    collection: string
    doc: string
    label: string
  }[]
}

/** What the inbox knows of a payment's payer before a person looks. */
type PayerReading = {
  /** A payer who pays on behalf of many: never matched to a member alone. */
  intermediary: boolean
  member: null | number | string
  /** How the member was found: a confirmed pairing, or a verified email. */
  via: 'email' | 'pairing' | null
}

/** What the inbox offers the person allocating a payment. */
export type InboxSuggestions = PayerReading & {
  candidates: AllocationCandidate[]
  /**
   * The member the candidates were asked for: the one a person chose, else
   * the payer as read.
   */
  candidatesFor: null | number | string
}

type Args = { payload: Payload; req: PayloadRequest }

/**
 * A payment as the Local API returns it: the app's generated type where it
 * has one.
 */
type IncomingPaymentDocument = DataFromCollectionSlug<
  typeof INCOMING_PAYMENTS_SLUG
>

const asRow = (doc: unknown): IncomingPaymentRow => doc as IncomingPaymentRow

/**
 * Returns who a payment's payer is, as far as the inbox can tell without a
 * person: the member a confirmed pairing names, else the member whose
 * verified email the source gave. An intermediary is nobody's.
 */
const getPayer = async ({
  payload,
  payment,
  req,
}: Args & { payment: IncomingPaymentRow }): Promise<PayerReading> => {
  const identity = payment.payer?.identity
  if (identity) {
    const pairing = (await payload.findOne({
      collection: PAYER_PAIRINGS_SLUG,
      depth: 0,
      overrideAccess: true,
      req,
      where: { identity: { equals: identity } },
    })) as { intermediary?: boolean | null; member?: unknown } | null
    if (pairing?.intermediary) {
      return { intermediary: true, member: null, via: null }
    }
    const member = getId(pairing?.member)
    if (member) return { intermediary: false, member, via: 'pairing' }
  }

  const email = payment.payer?.email
    ? normalizeEmail(payment.payer.email)
    : undefined
  // Only an address its owner has proven, where the auth collection has an
  // `emailVerified` field.
  const users = getPaymentOptions(payload).slugMap.users
  const verifies = payload.collections[users]?.config.flattenedFields.some(
    (field) => field.name === 'emailVerified',
  )
  if (email && verifies) {
    const { docs } = await payload.find({
      collection: users,
      depth: 0,
      limit: 2,
      pagination: false,
      overrideAccess: true,
      req,
      where: {
        and: [
          { email: { equals: email } },
          { emailVerified: { equals: true } },
        ],
      },
    })
    if (docs.length === 1) {
      return { intermediary: false, member: docs[0]!.id, via: 'email' }
    }
  }
  return { intermediary: false, member: null, via: null }
}

/**
 * Returns a function that answers whether an incoming payment already stands
 * behind a record, or an entry inside it.
 */
const allocatedLookup =
  ({ payload, req }: Args) =>
  async (
    collection: string,
    doc: number | string,
    entry?: null | string,
  ): Promise<boolean> => {
    const { totalDocs } = await payload.count({
      collection: INCOMING_PAYMENTS_SLUG,
      overrideAccess: true,
      req,
      where: entry
        ? { 'allocations.entry': { equals: entry } }
        : {
            and: [
              { 'allocations.collection': { equals: collection } },
              { 'allocations.doc': { equals: String(doc) } },
            ],
          },
    })
    return totalDocs > 0
  }

const DAY = 24 * 60 * 60 * 1000

/**
 * How many days apart two sources may date the same money: a credit's day
 * and its posting.
 */
const TWIN_DAYS = 7

/**
 * Returns the day a moment falls on in the app's time zone, as staff count
 * days.
 */
const siteDay = (payload: Payload, value: null | string | undefined): string =>
  value ? getDayInZone(value, getSiteTimezone(payload)) : ''

/**
 * Returns the members' open reports a payment could be: the one whose
 * number is the payment's reference, lower-cased (`reference`), and those of
 * its method and amount made between three weeks before it reached the bank
 * and a month after (`reported`), for a number mistyped or a check, whose
 * number no export carries. Each is offered on the record it was made
 * toward, for what that still owes, or as the donation it was.
 */
const reportCandidates = async ({
  forUser,
  payload,
  payment,
  req,
}: Args & {
  forUser?: PayloadRequest['user']
  payment: IncomingPaymentRow
}): Promise<AllocationCandidate[]> => {
  // Only a Zelle or a check is ever reported; the column holds nothing else.
  if (!isReportMethod(payment.method)) return []
  const key = getReferenceKey(payment.reference)
  const at = new Date(payment.receivedAt).getTime()
  const near: Where = {
    and: [
      { amount: { equals: payment.amount } },
      {
        createdAt: {
          greater_than_equal: new Date(at - 21 * DAY).toISOString(),
        },
      },
      { createdAt: { less_than_equal: new Date(at + 30 * DAY).toISOString() } },
    ],
  }
  // Read apart, so the 20 newest reports of the same amount do not leave
  // out the report with the payment's number.
  const find = async (match: Where) =>
    (
      await payload.find({
        collection: PAYMENT_REPORTS_SLUG,
        depth: 0,
        limit: 20,
        pagination: false,
        overrideAccess: true,
        req,
        sort: '-createdAt',
        where: {
          and: [
            { status: { equals: 'open' } },
            { method: { equals: payment.method } },
            { currency: { equals: payment.currency.toLowerCase() } },
            match,
          ],
        },
      })
    ).docs as unknown as ReportedPayment[]
  const numbered = key ? await find({ referenceKey: { equals: key } }) : []
  const docs = [
    ...numbered,
    ...(await find(near)).filter(
      (report) => !numbered.some((other) => other.id === report.id),
    ),
  ]
  const candidates: AllocationCandidate[] = []
  for (const report of docs) {
    const target = findReportTarget(payload, report.target)
    if (
      !target ||
      (forUser !== undefined && !target.allowed({ payload, user: forUser }))
    ) {
      continue
    }
    const member = getId(report.member)
    const record = await target.reports.open({
      details: report.details,
      doc: report.doc ?? null,
      member,
      payload,
      req,
    })
    if (!record) continue
    const why =
      key !== null && report.referenceKey === key ? 'reference' : 'reported'
    const label = `${record.label} · ${report.method === 'zelle' ? 'Zelle' : 'Check'} ${report.reference ?? ''} reported ${siteDay(payload, report.createdAt)}`
    if (report.doc) {
      const owing = record.owing ?? 0
      if (owing <= 0) continue
      candidates.push({
        amount: Math.min(owing, payment.amount),
        doc: report.doc,
        kind: 'settle',
        label,
        member,
        owing,
        report: String(report.id),
        ...(report.restIsDonation ? { restIsDonation: true } : {}),
        target: target.key,
        why,
      })
    } else {
      candidates.push({
        amount: payment.amount,
        kind: 'create',
        label,
        member,
        report: String(report.id),
        target: target.key,
        why,
      })
    }
  }
  return candidates
}

/**
 * Returns where a candidate stands in the list a person reads: the payment
 * whose number a member reported first, then a typed entry it confirms, then
 * a report like it, then what it would settle or add.
 */
const getCandidateRank = (candidate: AllocationCandidate): number =>
  candidate.why === 'reference'
    ? 0
    : candidate.kind === 'attach'
      ? 1
      : candidate.why === 'reported'
        ? 2
        : candidate.kind === 'settle'
          ? 3
          : 4

/**
 * Returns what a payment could be: every registered target's candidates for
 * the member the payer is known to be, or the member a person chose
 * (`member`), or, with no member, what an amount alone fits. Asked for a
 * person (`forUser`), only the targets they may allocate to answer, so
 * nobody is shown records a target keeps from them; the inbox's own reading
 * of a new payment asks every target. A suggestion is never an allocation.
 */
export const suggestAllocations = async ({
  forUser,
  member,
  payload,
  payment,
  req,
}: Args & {
  /**
   * The person the candidates are for: only targets they may allocate to
   * answer.
   */
  forUser?: PayloadRequest['user']
  /** A member a person chose, in place of the payer as the inbox read them. */
  member?: null | number | string
  payment: IncomingPaymentRow
}): Promise<InboxSuggestions> => {
  const payer = await getPayer({ payload, payment, req })
  const candidatesFor = member === undefined ? payer.member : member
  // A refund is never allocated: there is nothing to offer for it.
  if (payment.kind === 'refund') {
    return { ...payer, candidates: [], candidatesFor }
  }
  const isAllocated = allocatedLookup({ payload, req })
  const reported = await reportCandidates({ forUser, payload, payment, req })
  // A record a report already offers is offered once, with its report.
  const offered = new Set(
    reported.map((candidate) => `${candidate.target}|${candidate.doc ?? ''}`),
  )
  const candidates: AllocationCandidate[] = [...reported]
  for (const target of getAllocationTargets(payload)) {
    if (forUser !== undefined && !target.allowed({ payload, user: forUser })) {
      continue
    }
    const suggested = await target.suggest({
      isAllocated,
      member: candidatesFor,
      payload,
      payment,
      req,
    })
    candidates.push(
      ...suggested.filter(
        (candidate) =>
          !(
            candidate.kind === 'settle' &&
            offered.has(`${candidate.target}|${candidate.doc ?? ''}`)
          ),
      ),
    )
  }
  candidates.sort((a, b) => getCandidateRank(a) - getCandidateRank(b))
  return { ...payer, candidates, candidatesFor }
}

/**
 * Records what a source read, once: a payment whose key the source has
 * already given is passed over, so reading the same export twice records
 * nothing twice, and so is one whose number, amount and method another
 * source already recorded, since a statement and a bank feed report the
 * same money. Each new payment is marked `suggested` when the inbox has
 * something to offer for it.
 *
 * From a source that is the bank's own record of the money
 * (`settlesReports`), a payment whose number one member reported, that
 * nothing else claims, and that pays no more than is owing is allocated by
 * itself, with the rule named on its document; anything that stops that
 * allocation leaves it suggested for a person.
 */
export const recordIncomingPayments = async ({
  payload,
  req,
  rows,
  settlesReports = false,
  source,
}: Args & {
  rows: readonly IncomingPaymentInput[]
  /**
   * Whether the source is the bank's own record of the money: its statement
   * or its feed.
   */
  settlesReports?: boolean
  source: string
}): Promise<{
  applied: (number | string)[]
  created: (number | string)[]
  duplicates: number
}> => {
  const applied: (number | string)[] = []
  const created: (number | string)[] = []
  let duplicates = 0
  // Another source's record of the same money: its number, amount and
  // method, within days of it. Only across sources, since a source's own
  // repeat is its key's to catch, and a payer's name parsed as a number
  // would otherwise make their next donation of the same amount a twin.
  const recordedElsewhere = async (row: IncomingPaymentInput) => {
    const referenceKey = getReferenceKey(row.reference)
    if (!referenceKey) return false
    const at = new Date(row.receivedAt).getTime()
    const twin = (await payload.findOne({
      collection: INCOMING_PAYMENTS_SLUG,
      depth: 0,
      overrideAccess: true,
      req,
      where: {
        and: [
          { referenceKey: { equals: referenceKey } },
          { amount: { equals: row.amount } },
          { method: { equals: row.method } },
          { kind: { equals: 'payment' } },
          { source: { not_equals: source } },
          {
            receivedAt: {
              greater_than_equal: new Date(at - TWIN_DAYS * DAY).toISOString(),
            },
          },
          {
            receivedAt: {
              less_than_equal: new Date(at + TWIN_DAYS * DAY).toISOString(),
            },
          },
        ],
      },
    })) as { id: number | string } | null
    if (twin) {
      payload.logger.info({
        msg: `payment: ${source} ${row.key} is the payment ${String(twin.id)} another source recorded; left out`,
      })
    }
    return Boolean(twin)
  }
  for (const row of rows) {
    const existing = await payload.count({
      collection: INCOMING_PAYMENTS_SLUG,
      overrideAccess: true,
      req,
      where: {
        and: [
          { source: { equals: source } },
          { sourceKey: { equals: row.key } },
        ],
      },
    })
    if (existing.totalDocs > 0 || (await recordedElsewhere(row))) {
      duplicates += 1
      continue
    }
    const name = row.payer?.name?.trim() || null
    const doc = await payload.create({
      collection: INCOMING_PAYMENTS_SLUG,
      data: {
        amount: row.amount,
        // A select of lower-case codes, whatever case the source wrote.
        currency: row.currency.toLowerCase() as CurrencyCode,
        fee: row.fee ?? null,
        kind: 'payment',
        memo: row.memo ?? null,
        method: row.method,
        payer: {
          email: row.payer?.email
            ? normalizeEmail(row.payer.email) || null
            : null,
          identity: buildPayerIdentity(row.method, row.payer?.handle ?? name),
          name,
        },
        payerLabel: name ?? row.payer?.email ?? row.reference ?? row.key,
        raw: row.raw ?? null,
        receivedAt: row.receivedAt,
        reference: row.reference ?? null,
        referenceKey: getReferenceKey(row.reference),
        source,
        sourceKey: row.key,
        status: 'unmatched',
      },
      overrideAccess: true,
      req,
    })
    created.push(doc.id)
    if (
      await suggestAndSettle({
        payload,
        req,
        row: asRow(doc),
        settles: settlesReports,
        status: 'unmatched',
      })
    ) {
      applied.push(doc.id)
    }
  }
  return { applied, created, duplicates }
}

/**
 * Marks a payment `suggested` when it has anything to suggest, so a person
 * sees it, and applies the one rule that needs no person: a payment from
 * the bank's own record (`settles`) carrying exactly one open report's
 * number, for the whole of what that report says, settles it. Returns
 * whether the rule applied.
 */
const suggestAndSettle = async ({
  payload,
  req,
  row,
  settles,
  status,
}: Args & {
  row: IncomingPaymentRow
  settles: boolean
  status: string
}): Promise<boolean> => {
  const { candidates } = await suggestAllocations({
    payload,
    payment: row,
    req,
  })
  if (candidates.length === 0) return false
  if (status === 'unmatched') {
    await payload.update({
      collection: INCOMING_PAYMENTS_SLUG,
      id: row.id,
      data: { status: 'suggested' },
      depth: 0,
      overrideAccess: true,
      req,
    })
  }
  const reported = candidates.filter(
    (candidate) => candidate.why === 'reference',
  )
  const only = reported.length === 1 ? reported[0]! : null
  if (!settles || !only?.report) return false
  const report = await getReport({ id: only.report, payload, req })
  // The payment is the whole of what the member said they paid, and, for a
  // record, no more than it owes: anything else is a person's to place.
  const whole =
    report?.amount === row.amount &&
    (only.kind !== 'settle' || only.amount === row.amount)
  if (!whole) return false
  try {
    await applyAllocation({
      by: { rule: REPORTED_REFERENCE_RULE },
      id: row.id,
      member: only.member ?? null,
      parts: [
        {
          amount: row.amount,
          doc: only.doc,
          kind: only.kind,
          member: only.member,
          report: only.report,
          target: only.target,
        },
      ],
      payload,
      req,
    })
    return true
  } catch (error) {
    payload.logger.warn({
      err: error,
      msg: `payment: the payment ${String(row.id)} carries a reported number but was left for a person`,
    })
    return false
  }
}

/**
 * Returns the sources that are the bank's own record: its statement and its
 * feed.
 */
const getSettlingSources = (payload: Payload): Set<string> => {
  const { feed, profiles } = getPaymentOptions(payload).bank
  return new Set([
    ...[...profiles.keys()].map((key) => `bank:${key}`),
    ...(feed ? [feed.key] : []),
  ])
}

/**
 * Matches a member's report with the bank's payments already in the inbox,
 * as a payment arriving after it would be: each payment of its method and
 * currency that carries its number or its amount, received between a month
 * before the report and three weeks after, is suggested again, and one from
 * the bank's own record carrying its number settles it by the one rule. So
 * a member who reports after the money showed is settled at once. Returns
 * the payments it allocated.
 */
export const matchReportToPayments = async ({
  payload,
  report,
  req,
}: Args & { report: ReportedPayment }): Promise<(number | string)[]> => {
  const at = new Date(report.createdAt ?? Date.now()).getTime()
  const rows = (match: Where, limit: number) =>
    payload.find({
      collection: INCOMING_PAYMENTS_SLUG,
      depth: 0,
      limit,
      overrideAccess: true,
      pagination: false,
      req,
      sort: '-receivedAt',
      where: {
        and: [
          { status: { in: ['unmatched', 'suggested'] } },
          { kind: { equals: 'payment' } },
          { method: { equals: report.method } },
          { currency: { equals: report.currency } },
          {
            receivedAt: {
              greater_than_equal: new Date(at - 30 * DAY).toISOString(),
            },
          },
          {
            receivedAt: {
              less_than_equal: new Date(at + 21 * DAY).toISOString(),
            },
          },
          match,
        ],
      },
    })
  // The payment carrying the member's number first, however many of its
  // amount came in around it; then the newest payments of its amount.
  const [byNumber, byAmount] = await Promise.all([
    report.referenceKey
      ? rows({ referenceKey: { equals: report.referenceKey } }, 0)
      : null,
    rows({ amount: { equals: report.amount } }, 20),
  ])
  const seen = new Set<number | string>()
  const docs = [...(byNumber?.docs ?? []), ...byAmount.docs].filter(
    (doc) => !seen.has(doc.id) && Boolean(seen.add(doc.id)),
  )
  const settling = getSettlingSources(payload)
  const applied: (number | string)[] = []
  for (const doc of docs as unknown as (IncomingPaymentRow & {
    status: string
  })[]) {
    if (
      await suggestAndSettle({
        payload,
        req,
        row: doc,
        settles: settling.has(doc.source),
        status: doc.status,
      })
    ) {
      applied.push(doc.id)
    }
  }
  return applied
}

/**
 * Raises a refund for a person: money the processor sent back that no
 * plugin could settle by itself. The document names what the refunded
 * payment paid for and says what was done; it is never allocated, and is
 * set aside once a person has dealt with it. A key the source has already
 * given records nothing again.
 */
export const recordRefund = async ({
  payload,
  refund,
  req,
  source,
}: Args & {
  refund: RefundInput
  source: string
}): Promise<IncomingPaymentDocument | null> => {
  const existing = await payload.count({
    collection: INCOMING_PAYMENTS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { source: { equals: source } },
        { sourceKey: { equals: refund.key } },
      ],
    },
  })
  if (existing.totalDocs > 0) return null
  const name = refund.payer?.name?.trim() || null
  const email = refund.payer?.email
    ? normalizeEmail(refund.payer.email) || null
    : null
  return payload.create({
    collection: INCOMING_PAYMENTS_SLUG,
    data: {
      amount: refund.amount,
      currency: refund.currency.toLowerCase() as CurrencyCode,
      kind: 'refund',
      memo: refund.memo,
      method: refund.method,
      payer: { email, name },
      payerLabel: name ?? email ?? refund.reference ?? refund.key,
      raw: refund.raw ?? null,
      receivedAt: refund.receivedAt,
      reference: refund.reference ?? null,
      reverses: refund.reverses.map((record) => ({ ...record })),
      source,
      sourceKey: refund.key,
      status: 'unmatched',
    },
    overrideAccess: true,
    req,
  })
}

/**
 * Takes back a payment its source voided before it settled, such as a bank
 * feed's pending transaction. Not yet allocated, it is set aside saying so.
 * A payment never recorded, or already dealt with, changes nothing.
 *
 * Once allocated, it is treated as a debit the bank returned: each part
 * whose target can take its entry back does (the record owes again and its
 * member is told the payment did not go through), the reports it settled
 * are closed saying the bank voided it, and the payment is set aside. A part
 * no target takes back (a donation) is left for a person, with what it
 * leaves standing (its receipt). Either way a refund document tells staff
 * what was undone and what is theirs to decide; written after the reversal,
 * it is raised on a later read if it could not be then.
 */
export const voidIncomingPayment = async ({
  key,
  payload,
  req,
  source,
}: Args & { key: string; source: string }): Promise<
  'none' | 'raised' | 'set-aside'
> => {
  const payment = (await payload.findOne({
    collection: INCOMING_PAYMENTS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
    where: {
      and: [{ source: { equals: source } }, { sourceKey: { equals: key } }],
    },
  })) as (AllocatedRow & { status?: string }) | null
  if (!payment) return 'none'
  const targets = getAllocationTargets(payload)
  const locale = getFormattingLocale('en', getSiteCountry(payload))
  const voided = formatAmount(payment.amount, payment.currency, locale)
  const getDocumentLabel = (part: AllocatedPart) => getPartLabel(targets, part)
  const listed = (parts: Reversal[]) =>
    parts
      .map(
        ({ amount, label }) =>
          `${label} (${formatAmount(amount, payment.currency, locale)})`,
      )
      .join('; ')
  // A refund document that cannot be written now is written on a later read.
  const raise = (memo: string, parts: Reversal[]) =>
    recordRefund({
      payload,
      refund: {
        amount: payment.amount,
        currency: payment.currency,
        key: `${key}:void`,
        memo,
        method: payment.method,
        payer: { email: payment.payer?.email, name: payment.payer?.name },
        raw: { voided: payment.id },
        receivedAt: new Date().toISOString(),
        reference: payment.reference ?? null,
        reverses: parts.map(({ amount, collection, doc, label }) => ({
          amount,
          collection,
          doc,
          label,
        })),
      },
      req,
      source,
    }).catch((error: unknown) => {
      payload.logger.error({
        err: error,
        msg: `payment: the refund line for the voided payment ${String(payment.id)} was not written; the next read of its source raises it`,
      })
      return null
    })
  // The payment's row is locked before its status is read, as an allocation
  // locks it, so a void read beside an allocation sees it allocated.
  const locked = await withTransaction(req, async () => {
    await lockRow(req, { collection: INCOMING_PAYMENTS_SLUG, id: payment.id })
    const { allocations: stored, status } = (await payload.findByID({
      collection: INCOMING_PAYMENTS_SLUG,
      depth: 0,
      id: payment.id,
      overrideAccess: true,
      req,
    })) as typeof payment
    const allocations = stored ?? []
    if (status === 'ignored') return { allocations, step: 'ignored' as const }
    if (status !== 'allocated') {
      await payload.update({
        collection: INCOMING_PAYMENTS_SLUG,
        id: payment.id,
        data: {
          ignoredReason:
            'The bank voided this payment before it posted: the money did not arrive.',
          status: 'ignored',
        },
        depth: 0,
        overrideAccess: true,
        req,
      })
      return { step: 'set-aside' as const }
    }
    const undone: (Reversal & { told: boolean })[] = []
    const left: Reversal[] = []
    for (const part of allocations) {
      const target = targets.find((candidate) => candidate.key === part.target)
      const reversal = {
        amount: part.amount,
        collection: part.collection,
        doc: part.doc,
        label: getDocumentLabel(part),
      }
      const takenBack =
        target?.reverse && part.entry
          ? await target.reverse({
              part: { amount: part.amount, doc: part.doc, entry: part.entry },
              payload,
              payment,
              req,
            })
          : false
      if (takenBack) {
        undone.push({ ...reversal, told: takenBack.told })
        continue
      }
      const standing = await target?.standing?.({
        part: { amount: part.amount, doc: part.doc, entry: part.entry },
        payload,
        payment,
        req,
      })
      left.push(
        standing
          ? { ...reversal, label: `${reversal.label}, ${standing}` }
          : reversal,
      )
    }
    const { docs: settled } = await payload.find({
      collection: PAYMENT_REPORTS_SLUG,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      where: {
        and: [
          { incomingPayment: { equals: payment.id } },
          { status: { equals: 'settled' } },
        ],
      },
    })
    for (const report of settled as { id: number | string }[]) {
      await payload.update({
        collection: PAYMENT_REPORTS_SLUG,
        data: {
          closedReason: `The bank voided the payment of ${voided} it was settled by: the money did not arrive.`,
          status: 'closed',
        } as never,
        depth: 0,
        id: report.id,
        overrideAccess: true,
        req,
      })
    }
    await payload.update({
      collection: INCOMING_PAYMENTS_SLUG,
      id: payment.id,
      data: {
        ignoredReason:
          left.length === 0
            ? 'The bank voided this payment after it was allocated: what it paid for owes again.'
            : 'The bank voided this payment after it was allocated: what was not taken back is on its refund line, for a person.',
        status: 'ignored',
      },
      depth: 0,
      overrideAccess: true,
      req,
    })
    return { left, step: 'reversed' as const, undone }
  })
  if (locked.step === 'set-aside') return 'set-aside'
  if (locked.step === 'ignored') {
    const { allocations } = locked
    if (allocations.length === 0) return 'none'
    // Set aside by an earlier read whose refund document was not written:
    // what each part became is no longer known, so the document names them
    // all.
    const parts = allocations.map((part) => ({
      amount: part.amount,
      collection: part.collection,
      doc: part.doc,
      label: getDocumentLabel(part),
    }))
    const raised = await raise(
      [
        `The bank voided a payment of ${voided} after it had been allocated: the money did not arrive.`,
        `It had paid for ${listed(parts)}; what could be was taken back when the void was read, and this line was not written then.`,
        'Check which still stand, and tell whoever paid.',
        'Set this aside once dealt with, saying what was done.',
      ].join(' '),
      parts,
    )
    return raised ? 'raised' : 'none'
  }
  const { left, undone } = locked
  const memo = [
    `The bank voided a payment of ${voided} after it had been allocated: the money did not arrive.`,
    undone.length > 0 ? `Taken back, and owing again: ${listed(undone)}.` : '',
    undone.some(({ told }) => told)
      ? `Its member was told the payment did not go through: ${listed(undone.filter(({ told }) => told))}.`
      : '',
    undone.some(({ told }) => !told)
      ? `No message went out for ${listed(undone.filter(({ told }) => !told))}: tell whoever paid.`
      : '',
    left.length > 0
      ? `Not taken back: ${listed(left)}. Decide what stands, and tell whoever paid.`
      : '',
    'Set this aside once dealt with, saying what was done.',
  ]
    .filter(Boolean)
    .join(' ')
  const raised = await raise(memo, [...undone, ...left])
  return raised ? 'raised' : 'set-aside'
}

/** What a voided payment had paid for, as the refund document names it. */
type Reversal = {
  amount: number
  collection: string
  doc: string
  label: string
}

/** One part of an allocation, as the payment's document keeps it. */
type AllocatedPart = {
  amount: number
  collection: string
  doc: string
  entry?: null | string
  target: string
}

/** A payment and what it was allocated to. */
type AllocatedRow = IncomingPaymentRow & {
  allocations?: AllocatedPart[] | null
}

/** Returns a part as a person reads it: its target's name and the record. */
const getPartLabel = (
  targets: readonly AllocationTarget[],
  part: AllocatedPart,
): string =>
  `${targets.find((candidate) => candidate.key === part.target)?.label ?? part.target} ${part.doc}`

/**
 * Returns what a source's payments, found by their reference, were
 * allocated to by a person: a payment no plugin could record is raised here,
 * and the record a person makes of it keeps no processor reference, so a
 * refund or dispute of it finds it only here. Each part is named with what
 * it leaves standing (a sent receipt), for the person who decides.
 */
export const getAllocationsByReference = async ({
  payload,
  references,
  req,
  source,
}: Args & {
  references: readonly string[]
  source: string
}): Promise<Reversal[]> => {
  if (references.length === 0) return []
  const { docs } = await payload.find({
    collection: INCOMING_PAYMENTS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { source: { equals: source } },
        { status: { equals: 'allocated' } },
        { reference: { in: [...references] } },
      ],
    },
  })
  const targets = getAllocationTargets(payload)
  const parts: Reversal[] = []
  for (const payment of docs as unknown as AllocatedRow[]) {
    for (const part of payment.allocations ?? []) {
      const standing = await targets
        .find((candidate) => candidate.key === part.target)
        ?.standing?.({ part, payload, payment, req })
      const label = getPartLabel(targets, part)
      parts.push({
        amount: part.amount,
        collection: part.collection,
        doc: part.doc,
        label: standing ? `${label}, ${standing}` : label,
      })
    }
  }
  return parts
}

/** Who allocates: a person, or the one rule that may without one. */
type AllocatedBy =
  | { rule: typeof REPORTED_REFERENCE_RULE; user?: undefined }
  | { rule?: undefined; user: NonNullable<PayloadRequest['user']> }

/**
 * Allocates a payment, for a person or by a rule: the whole amount, split
 * across targets, each part written by its target, all or nothing. A part
 * that names a member's report settles it, with this payment as its money.
 */
const applyAllocation = async ({
  by,
  id,
  member,
  parts,
  payload,
  remember,
  req,
}: Args & {
  by: AllocatedBy
  id: number | string
  member?: null | number | string
  parts: readonly (AllocationPart & { target: string })[]
  remember?: boolean
}) => {
  const user = by.user
  if (parts.length === 0) {
    throw new APIError('Say what the payment was for.', 400)
  }
  const targets = getAllocationTargets(payload)

  return withTransaction(req, async () => {
    // Two people cannot allocate one payment at once: its row is locked for
    // the transaction before its status is read.
    await lockRow(req, { collection: INCOMING_PAYMENTS_SLUG, id })
    const payment = asRow(
      await payload.findByID({
        collection: INCOMING_PAYMENTS_SLUG,
        id,
        depth: 0,
        overrideAccess: true,
        req,
      }),
    )
    if (payment.kind === 'refund') {
      throw new APIError(
        'A refund is not allocated; set it aside, saying what was done, once it is dealt with.',
        409,
      )
    }
    const status = (payment as { status?: string }).status
    if (status === 'allocated' || status === 'ignored') {
      throw new APIError(
        status === 'allocated'
          ? 'This payment has already been allocated.'
          : 'This payment was set aside; reopen it before allocating it.',
        409,
      )
    }
    const total = parts.reduce((sum, part) => sum + part.amount, 0)
    if (
      parts.some((part) => !Number.isInteger(part.amount) || part.amount <= 0)
    ) {
      throw new APIError('Every part needs an amount above zero.', 400)
    }
    if (total !== payment.amount) {
      throw new APIError(
        'The parts must add up to the whole payment, no more and no less.',
        400,
      )
    }

    const allocations = []
    for (const part of parts) {
      const target = targets.find((candidate) => candidate.key === part.target)
      if (!target) {
        throw new APIError(`Nothing takes payments as “${part.target}”.`, 400)
      }
      if (user && !target.allowed(req)) {
        throw new APIError(
          `You may not allocate a payment to ${target.label}.`,
          403,
        )
      }
      const report = part.report
        ? await reportToSettle({ part, payload, req, target: target.key })
        : null
      const allocating = {
        part: { ...part, member: part.member ?? member ?? undefined },
        payload,
        payment,
        report,
        req,
      }
      const written = report
        ? await allocateForReport(req, (settling) =>
            target.allocate({ ...allocating, req: settling }),
          )
        : await target.allocate(allocating)
      if (report) {
        await settleReport({
          by: user?.id ?? null,
          incomingPayment: payment.id,
          payload,
          report,
          req,
          rule: by.rule ?? null,
          written,
        })
      }
      allocations.push({
        amount: part.amount,
        collection: written.collection,
        doc: String(written.doc),
        entry: written.entry ?? null,
        kind: part.kind,
        target: target.key,
      })
    }

    const identity = payment.payer?.identity
    if (user && remember && member && identity) {
      const known = (await payload.findOne({
        collection: PAYER_PAIRINGS_SLUG,
        depth: 0,
        overrideAccess: true,
        req,
        where: { identity: { equals: identity } },
      })) as { intermediary?: boolean | null } | null
      if (known?.intermediary) {
        throw new APIError(
          'This payer is an intermediary and is never paired with a member.',
          400,
        )
      }
      if (!known) {
        await payload.create({
          collection: PAYER_PAIRINGS_SLUG,
          data: {
            confirmedBy: user.id,
            identity,
            intermediary: false,
            label: payment.payer?.name ?? identity,
            // An id as the app's database types it.
            member: member as never,
            method: payment.method,
          },
          depth: 0,
          overrideAccess: true,
          req,
        })
      }
    }

    const allocated = await payload.update({
      collection: INCOMING_PAYMENTS_SLUG,
      id,
      data: {
        allocatedAt: new Date().toISOString(),
        allocatedBy: user?.id ?? null,
        allocatedRule: by.rule ?? null,
        allocations,
        status: 'allocated',
      },
      overrideAccess: true,
      req,
    })
    return allocated
  })
}

/**
 * Returns the open report a part names, under its row lock, for the target
 * and the record the part is for; otherwise the allocation is refused, since
 * a report withdrawn or settled a moment ago is no longer anything's to
 * settle.
 */
const reportToSettle = async ({
  part,
  payload,
  req,
  target,
}: Args & {
  part: AllocationPart
  target: string
}): Promise<ReportedPayment> => {
  await lockRow(req, { collection: PAYMENT_REPORTS_SLUG, id: part.report! })
  const report = await getReport({ id: part.report!, payload, req })
  if (
    report?.status !== 'open' ||
    report.target !== target ||
    (report.doc ?? undefined) !== (part.doc ?? undefined)
  ) {
    throw new APIError(
      'The member’s report is no longer open, or is for something else.',
      409,
    )
  }
  return report
}

/**
 * Allocates a payment as a person confirms it: its whole amount, split
 * across as many targets as it was for, each part written by the plugin
 * that owns the target, all or nothing. With `remember`, the payer is
 * paired with the member so the next payment from them matches itself,
 * never for an intermediary and never without a person's say.
 */
export const allocateIncomingPayment = async ({
  req,
  ...args
}: Args & {
  id: number | string
  /** The member the payment is from, when one is: what a pairing remembers. */
  member?: null | number | string
  parts: readonly (AllocationPart & { target: string })[]
  remember?: boolean
}): Promise<IncomingPaymentDocument> => {
  const user = req.user
  if (!user) throw new APIError('Sign in to allocate a payment.', 401)
  return applyAllocation({ ...args, by: { user }, req })
}

/**
 * Sets a payment aside with a reason (a transfer between the organization's
 * own accounts, a grant with no donor to name), or takes it back up with a
 * `null` reason. Nothing allocated is ever set aside, and a payment the bank
 * voided after it was allocated is never taken back up: its money did not
 * arrive.
 */
export const setIncomingPaymentAside = async ({
  id,
  payload,
  reason,
  req,
}: Args & {
  id: number | string
  reason: null | string
}): Promise<IncomingPaymentDocument> =>
  // The row is locked before its status is read, as an allocation locks it.
  withTransaction(req, async () => {
    await lockRow(req, { collection: INCOMING_PAYMENTS_SLUG, id })
    const payment = await payload.findByID({
      collection: INCOMING_PAYMENTS_SLUG,
      id,
      depth: 0,
      overrideAccess: true,
      req,
    })
    if ((payment as { status?: string }).status === 'allocated') {
      throw new APIError('This payment has already been allocated.', 409)
    }
    if (
      reason === null &&
      ((payment as { allocations?: unknown[] | null }).allocations ?? [])
        .length > 0
    ) {
      throw new APIError(
        'The bank voided this payment after it was allocated; its refund line says what to do.',
        409,
      )
    }
    if (reason === null) {
      const { candidates } = await suggestAllocations({
        payload,
        payment: asRow(payment),
        req,
      })
      return payload.update({
        collection: INCOMING_PAYMENTS_SLUG,
        id,
        data: {
          ignoredReason: null,
          status: candidates.length > 0 ? 'suggested' : 'unmatched',
        },
        overrideAccess: true,
        req,
      })
    }
    if (!reason.trim()) throw new APIError('Say why it is set aside.', 400)
    return payload.update({
      collection: INCOMING_PAYMENTS_SLUG,
      id,
      data: { ignoredReason: reason.trim(), status: 'ignored' },
      overrideAccess: true,
      req,
    })
  })
