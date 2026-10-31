import type {
  CollectionAfterChangeHook,
  Payload,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { lockRow } from '@pravahaone/shared/payload'
import {
  refuse,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import {
  allocationTargetsOf,
  type AllocationTarget,
  type IncomingPaymentRow,
  type ReportedPayment,
  type ReportHooks,
} from '../inbox/registry'
import { methodsOfferedFor } from '../instructions/read'
import {
  checkDetailsOf,
  checkKeyOf,
  isReportMethod,
  referenceKeyOf,
  zelleNumberOf,
  type CheckDetails,
  type CheckProblem,
} from '../lib/reported'
import { paymentOptions } from '../options'
import { INCOMING_PAYMENTS_SLUG, PAYMENT_REPORTS_SLUG } from '../slugs'

/** The source a payment written from a report says it came through: a person, receiving it. */
export const REPORTED_SOURCE = 'report'

/**
 * Who a ledger entry written for `payment` says wrote it: a person, when it
 * is a report someone received (a later bank row attaches to it as to any
 * entry a person typed), else the inbox.
 */
export const entrySourceOf = (
  payment: Pick<IncomingPaymentRow, 'source'>,
): 'inbox' | 'staff' => (payment.source === REPORTED_SOURCE ? 'staff' : 'inbox')

/**
 * Set on the request while a report is being settled through its target, so
 * that the record's own "paid, so the report is done" hook leaves the
 * report to the settlement that names its money.
 */
const SETTLING_REPORT = 'pravaha.payment.settlingReport'

type Args = { payload: Payload; req: PayloadRequest }

/** A target that takes reports, its hooks in hand. */
export type ReportTarget = AllocationTarget & { reports: ReportHooks }

/** The target a report names, where it takes reports. */
export const reportTargetOf = (
  payload: Payload,
  key: unknown,
): ReportTarget | undefined =>
  allocationTargetsOf(payload).find(
    (target): target is ReportTarget =>
      target.key === key && target.reports !== undefined,
  )

/** Returns a report as stored, read with `overrideAccess`, or `null`. */
export const readReport = async ({
  id,
  payload,
  req,
}: Args & { id: number | string }): Promise<null | ReportedPayment> =>
  (await payload.findByID({
    collection: PAYMENT_REPORTS_SLUG,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
  })) as null | ReportedPayment

/**
 * Returns whether a number is already claimed: by another report that is
 * open or settled, or, for a Zelle, by a bank payment already allocated. A
 * number settles one payment once.
 */
const claimed = async ({
  except,
  key,
  method,
  payload,
  req,
}: Args & {
  except?: number | string
  key: string
  method: string
}): Promise<boolean> => {
  const reports = await payload.count({
    collection: PAYMENT_REPORTS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { referenceKey: { equals: key } },
        { status: { in: ['open', 'settled'] } },
        ...(except === undefined ? [] : [{ id: { not_equals: except } }]),
      ],
    },
  })
  if (reports.totalDocs > 0 || method !== 'zelle') {
    return reports.totalDocs > 0
  }
  const rows = await payload.count({
    collection: INCOMING_PAYMENTS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { referenceKey: { equals: key } },
        { status: { equals: 'allocated' } },
      ],
    },
  })
  return rows.totalDocs > 0
}

/** What a member sends to report a payment, as typed. */
export type ReportInput = {
  amount?: unknown
  check?: unknown
  /** What the target reads into what it keeps: where a gift is for. */
  details?: unknown
  doc?: unknown
  method?: unknown
  payerName?: unknown
  reference?: unknown
  restIsGift?: unknown
  target?: unknown
}

/** Returns the refusal for the part of a check that cannot be right. */
const checkRefusal = (problem: CheckProblem) => {
  switch (problem) {
    case 'accountLast4':
      return refuse(
        400,
        'payment.refusals.check.accountLast4',
        'Type the last four digits of the account the check is from.',
      )
    case 'number':
      return refuse(
        400,
        'payment.refusals.check.number',
        'Type the check’s number as printed on it.',
      )
    case 'routing':
      return refuse(
        400,
        'payment.refusals.check.routing',
        'That routing number is not one a bank uses.',
      )
    case 'writtenOn':
      return refuse(
        400,
        'payment.refusals.check.writtenOn',
        'Type the date written on the check.',
      )
  }
}

/**
 * Writes a member's report for `reportPayment`: checked, claimed, written
 * and marked on its record, before it is matched with the bank's payments.
 */
export const writeReport = async ({
  input,
  req,
}: {
  input: ReportInput
  req: PayloadRequest
}): Promise<ReportedPayment> => {
  const user = requireUser(req, 'payment.refusals.signInRequired')
  const { payload } = req
  const target = reportTargetOf(payload, input.target)
  if (!target) {
    throw refuse(
      404,
      'payment.refusals.reportNotFound',
      'There is nothing of yours to pay toward there.',
    )
  }
  const method = input.method
  if (
    !isReportMethod(method) ||
    !(await methodsOfferedFor(payload, target.reports.purpose, req)).includes(
      method,
    )
  ) {
    throw refuse(
      400,
      'payment.refusals.methodNotTaken',
      'The organization does not take payments that way here.',
    )
  }
  const doc =
    typeof input.doc === 'string' || typeof input.doc === 'number'
      ? String(input.doc)
      : null
  const record = await target.reports.open({
    details: input.details,
    doc,
    member: user.id,
    payload,
    req,
  })
  if (!record || (doc === null && record.owing !== null)) {
    throw refuse(
      404,
      'payment.refusals.reportNotFound',
      'There is nothing of yours to pay toward there.',
    )
  }
  const amount = input.amount
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) {
    throw refuse(400, 'payment.refusals.amount', 'Say how much you sent.')
  }
  if (record.owing !== null && record.owing <= 0) {
    throw refuse(
      409,
      'payment.refusals.nothingOwing',
      'Nothing is owing there.',
    )
  }

  let check: CheckDetails | null = null
  let reference: string
  let key: string
  if (method === 'zelle') {
    const number = zelleNumberOf(input.reference)
    if (!number) {
      throw refuse(
        400,
        'payment.refusals.zelleNumber',
        'Type the transaction number your bank shows for the payment.',
      )
    }
    reference = number
    key = referenceKeyOf(number)!
  } else {
    const read = checkDetailsOf(input.check ?? {})
    if ('problem' in read) throw checkRefusal(read.problem)
    check = read.check
    reference = check.number
    key = checkKeyOf(check)
  }
  const payerName =
    method === 'zelle' && typeof input.payerName === 'string'
      ? input.payerName.trim().slice(0, 120) || null
      : null

  return withTransaction(req, async () => {
    // The member's row is taken first, so two sends of one report at once
    // meet one after the other and the second corrects the first.
    // shortcut: two members sending one number at the same moment can still
    // both be written; a unique index on the open reports' number would stop it.
    await lockRow(req, {
      collection: paymentOptions(payload).slugs.users,
      id: user.id,
    })
    const existing = doc
      ? (
          await payload.find({
            collection: PAYMENT_REPORTS_SLUG,
            depth: 0,
            limit: 1,
            pagination: false,
            overrideAccess: true,
            req,
            where: {
              and: [
                { target: { equals: target.key } },
                { doc: { equals: doc } },
                { member: { equals: user.id } },
                { status: { equals: 'open' } },
              ],
            },
          })
        ).docs[0]
      : undefined
    if (
      await claimed({
        except: existing?.id,
        key,
        method,
        payload,
        req,
      })
    ) {
      throw refuse(
        409,
        'payment.refusals.referenceTaken',
        'That number is already recorded against another payment.',
      )
    }
    const data = {
      amount,
      // A group is left out rather than nulled: there is no check to describe.
      ...(check ? { check } : {}),
      currency: record.currency.toLowerCase(),
      details: record.details ?? null,
      doc,
      label: record.label,
      member: user.id,
      method,
      // A number corrected is looked for afresh, from now.
      notFoundAt: null,
      reportedAt: new Date().toISOString(),
      payerName,
      reference,
      referenceKey: key,
      // The member's wish for what a payment over the debt leaves: staff's
      // to confirm when they split it. A gift has no debt to be over.
      restIsGift: doc !== null && input.restIsGift === true,
      status: 'open' as const,
      target: target.key,
      title: `${method === 'zelle' ? `Zelle ${reference}` : `Check #${reference}`} · ${record.label}`,
    }
    const report = (existing
      ? await payload.update({
          collection: PAYMENT_REPORTS_SLUG,
          data,
          depth: 0,
          id: existing.id,
          overrideAccess: true,
          req,
        })
      : await payload.create({
          collection: PAYMENT_REPORTS_SLUG,
          data,
          depth: 0,
          overrideAccess: true,
          req,
        })) as unknown as ReportedPayment
    if (doc) {
      await target.reports.mark?.({ doc, payload, report: report.id, req })
    }
    return report
  })
}

/**
 * Returns an open report the request may act on, under its row lock, or
 * throws the refusal.
 */
export const openReport = async ({
  id,
  mine,
  req,
}: {
  id: number | string
  /** The member taking back their own: anyone else's reads as not found. */
  mine?: number | string
  req: PayloadRequest
}): Promise<ReportedPayment> => {
  const report = await readReport({ id, payload: req.payload, req })
  if (
    !report ||
    (mine !== undefined && String(idOf(report.member)) !== String(mine))
  ) {
    throw refuse(
      404,
      'payment.refusals.reportNotFound',
      'There is nothing of yours to pay toward there.',
    )
  }
  await lockRow(req, { collection: PAYMENT_REPORTS_SLUG, id: report.id })
  const locked = (await readReport({ id, payload: req.payload, req }))!
  if (locked.status !== 'open') {
    throw refuse(
      409,
      'payment.refusals.reportNotOpen',
      'That report is no longer open.',
    )
  }
  return locked
}

/** The record no longer waits for the report's money. */
export const unmark = async (
  report: ReportedPayment,
  { payload, req }: Args,
): Promise<void> => {
  if (!report.doc) return
  await reportTargetOf(payload, report.target)?.reports.mark?.({
    doc: report.doc,
    payload,
    report: null,
    req,
  })
}

/**
 * Withdraws a member's report of theirs that is still open: they sent
 * nothing, or typed it against the wrong thing.
 */
export const withdrawReport = async ({
  id,
  req,
}: {
  id: number | string
  req: PayloadRequest
}): Promise<ReportedPayment> => {
  const user = requireUser(req, 'payment.refusals.signInRequired')
  return withTransaction(req, async () => {
    const report = await openReport({ id, mine: user.id, req })
    const updated = (await req.payload.update({
      collection: PAYMENT_REPORTS_SLUG,
      data: {
        resolvedAt: new Date().toISOString(),
        status: 'withdrawn',
      } as never,
      depth: 0,
      id: report.id,
      overrideAccess: true,
      req,
    })) as unknown as ReportedPayment
    await unmark(report, { payload: req.payload, req })
    return updated
  })
}

/**
 * A report is settled: what its target wrote for it (the entry on the
 * record, or the donation a gift became), the bank's row where one proved
 * it, and who did it: a person, or the rule that allocated without one.
 * The record stops waiting.
 */
export const settleReport = async ({
  by,
  incomingPayment,
  payload,
  report,
  req,
  rule,
  written,
}: Args & {
  by: null | number | string
  incomingPayment: null | number | string
  report: ReportedPayment
  rule: null | string
  written: { doc: string; entry?: null | string }
}): Promise<void> => {
  await payload.update({
    collection: PAYMENT_REPORTS_SLUG,
    data: {
      entry: written.entry ?? written.doc,
      incomingPayment,
      resolvedAt: new Date().toISOString(),
      resolvedBy: by,
      resolvedRule: rule,
      status: 'settled',
    } as never,
    depth: 0,
    id: report.id,
    overrideAccess: true,
    req,
  })
  await unmark(report, { payload, req })
}

/**
 * Writes what a report's target writes for a payment (the payment entry, the
 * donation), with the request marked as settling the report, so the
 * record's own "paid in full" hook leaves the report alone.
 */
export const allocateForReport = async <T>(
  req: PayloadRequest,
  work: () => Promise<T>,
): Promise<T> => {
  const before = req.context[SETTLING_REPORT]
  req.context[SETTLING_REPORT] = true
  try {
    return await work()
  } finally {
    req.context[SETTLING_REPORT] = before
  }
}

/**
 * A person records a reported payment as received (a check in hand, a
 * Zelle they saw arrive) on what it is for, as though they had typed it
 * there: the record's target writes it as a person's entry (a booking's
 * ledger, a new donation for a gift), and the bank's row attaches to it
 * when the export is read. Only someone who looks after what it is for may,
 * as for an allocation; `amount` corrects what the member said.
 */
export const receiveReport = async ({
  amount,
  id,
  req,
}: {
  amount?: number
  id: number | string
  req: PayloadRequest
}): Promise<ReportedPayment> => {
  const user = requireUser(req, 'payment.refusals.signInRequired')
  const { payload } = req
  return withTransaction(req, async () => {
    const report = await openReport({ id, req })
    const target = reportTargetOf(payload, report.target)
    if (!target?.allowed(req)) {
      throw refuse(
        403,
        'payment.refusals.notTheirs',
        'You may not record payments there.',
      )
    }
    const received = amount ?? report.amount
    const member = idOf(report.member)
    const payment: IncomingPaymentRow = {
      amount: received,
      currency: report.currency,
      id: report.id,
      kind: 'payment',
      memo: null,
      method: report.method,
      payer: { name: report.payerName ?? null },
      receivedAt: new Date().toISOString(),
      reference: report.reference ?? null,
      source: REPORTED_SOURCE,
      sourceKey: `${REPORTED_SOURCE}:${report.id}`,
    }
    const written = await allocateForReport(req, () =>
      target.allocate({
        part: {
          amount: received,
          doc: report.doc ?? undefined,
          kind: report.doc ? 'settle' : 'create',
          member,
          report: String(report.id),
        },
        payload,
        payment,
        report,
        req,
      }),
    )
    await settleReport({
      by: user.id,
      incomingPayment: null,
      payload,
      report,
      req,
      rule: null,
      written,
    })
    return (await readReport({ id, payload, req }))!
  })
}

/**
 * Closes a report nothing came for, with the person's reason; the record
 * owes again.
 */
export const closeReport = async ({
  id,
  reason,
  req,
}: {
  id: number | string
  reason: string
  req: PayloadRequest
}): Promise<ReportedPayment> => {
  const { payload } = req
  return withTransaction(req, async () => {
    const report = await openReport({ id, req })
    const updated = (await payload.update({
      collection: PAYMENT_REPORTS_SLUG,
      data: {
        closedReason: reason,
        resolvedAt: new Date().toISOString(),
        resolvedBy: req.user?.id ?? null,
        status: 'closed',
      } as never,
      depth: 0,
      id: report.id,
      overrideAccess: true,
      req,
    })) as unknown as ReportedPayment
    await unmark(report, { payload, req })
    return updated
  })
}

/**
 * A record's after-change hook: once it is paid in full while a report
 * toward it is still open (paid at a desk, typed in by a person, matched
 * through another row), the report needs nothing more and is settled as
 * such. A settlement through the report's own target names its money
 * itself and is left to do so.
 */
export const reportEndsWhenPaid =
  ({
    isPaid,
    reportOf,
  }: {
    isPaid: (doc: Record<string, unknown>) => boolean
    reportOf: (doc: Record<string, unknown>) => unknown
  }): CollectionAfterChangeHook<TypeWithID> =>
  async ({ doc, req }) => {
    const id = idOf(reportOf(doc))
    if (id === undefined || !isPaid(doc) || req.context[SETTLING_REPORT]) {
      return doc
    }
    const report = await readReport({ id, payload: req.payload, req })
    if (report?.status !== 'open') return doc
    await settleReport({
      by: req.user?.id ?? null,
      incomingPayment: null,
      payload: req.payload,
      report,
      req,
      rule: 'paid-in-full',
      written: { doc: String(doc.id) },
    })
    return doc
  }
