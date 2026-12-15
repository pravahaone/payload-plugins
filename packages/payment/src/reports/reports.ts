import {
  isolateObjectProperty,
  ValidationError,
  type CollectionAfterChangeHook,
  type Payload,
  type PayloadRequest,
  type TaskConfig,
  type TypeWithID,
} from 'payload'

import { getId } from '@pravahaone/shared'
import {
  lockRow,
  createRefusalError,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import {
  getAllocationTargets,
  type AllocationTarget,
  type IncomingPaymentRow,
  type ReportedPayment,
  type ReportHooks,
} from '../inbox/registry'
import { getOfferedMethods } from '../instructions/read'
import type { CurrencyCode } from '../lib/currencies'
import {
  parseCheckDetails,
  getCheckKey,
  isReportMethod,
  getReferenceKey,
  normalizeZelleNumber,
  type CheckDetails,
  type CheckProblem,
} from '../lib/report-details'
import { getPaymentOptions } from '../options'
import { INCOMING_PAYMENTS_SLUG, PAYMENT_REPORTS_SLUG } from '../slugs'

/**
 * The source a payment written from a report names: a person who received
 * it.
 */
export const REPORTED_SOURCE = 'report'

/**
 * Returns who a payment entry written for `payment` says wrote it: a person
 * (`staff`) when it is a report someone received (a later bank payment
 * attaches to it as to any entry a person typed), else the inbox.
 */
export const getEntrySource = (
  payment: Pick<IncomingPaymentRow, 'source'>,
): 'inbox' | 'staff' => (payment.source === REPORTED_SOURCE ? 'staff' : 'inbox')

/**
 * The `req.context` key set while a report is being settled through its
 * target, so that the record's own "paid, so the report is done" hook
 * (`closeReportWhenPaid`) leaves the report to the settlement that names
 * its money.
 */
const SETTLING_REPORT = 'pravaha.payment.settlingReport'

type Args = { payload: Payload; req: PayloadRequest }

/** A target that takes reports, its hooks in hand. */
export type ReportTarget = AllocationTarget & { reports: ReportHooks }

/** Returns the target a report names, where it takes reports. */
export const findReportTarget = (
  payload: Payload,
  key: unknown,
): ReportTarget | undefined =>
  getAllocationTargets(payload).find(
    (target): target is ReportTarget =>
      target.key === key && target.reports !== undefined,
  )

/** Returns a report as stored, read with `overrideAccess`, or `null`. */
export const getReport = async ({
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
  /** What the target reads into what it keeps: where a donation is for. */
  details?: unknown
  doc?: unknown
  method?: unknown
  payerName?: unknown
  reference?: unknown
  restIsDonation?: unknown
  target?: unknown
}

/** Returns the refusal for a number another payment already holds. */
const numberTaken = () =>
  createRefusalError(
    409,
    'payment.refusals.referenceTaken',
    'That number is already recorded against another payment.',
  )

/** Returns the refusal for the part of a check that cannot be right. */
const createCheckError = (problem: CheckProblem) => {
  switch (problem) {
    case 'accountLast4':
      return createRefusalError(
        400,
        'payment.refusals.check.accountLast4',
        'Type the last four digits of the account the check is from.',
      )
    case 'number':
      return createRefusalError(
        400,
        'payment.refusals.check.number',
        'Type the check’s number as printed on it.',
      )
    case 'routing':
      return createRefusalError(
        400,
        'payment.refusals.check.routing',
        'That routing number is not one a bank uses.',
      )
    case 'writtenOn':
      return createRefusalError(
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
  const target = findReportTarget(payload, input.target)
  if (!target) {
    throw createRefusalError(
      404,
      'payment.refusals.reportNotFound',
      'There is nothing of yours to pay toward there.',
    )
  }
  const method = input.method
  if (
    !isReportMethod(method) ||
    !(await getOfferedMethods(payload, target.reports.purpose, req)).includes(
      method,
    )
  ) {
    throw createRefusalError(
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
    throw createRefusalError(
      404,
      'payment.refusals.reportNotFound',
      'There is nothing of yours to pay toward there.',
    )
  }
  const amount = input.amount
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0) {
    throw createRefusalError(
      400,
      'payment.refusals.amount',
      'Say how much you sent.',
    )
  }
  if (record.owing !== null && record.owing <= 0) {
    throw createRefusalError(
      409,
      'payment.refusals.nothingOwing',
      'Nothing is owing there.',
    )
  }

  let check: CheckDetails | null = null
  let reference: string
  let key: string
  if (method === 'zelle') {
    const number = normalizeZelleNumber(input.reference)
    if (!number) {
      throw createRefusalError(
        400,
        'payment.refusals.zelleNumber',
        'Type the transaction number your bank shows for the payment.',
      )
    }
    reference = number
    key = getReferenceKey(number)!
  } else {
    const read = parseCheckDetails(input.check ?? {})
    if ('problem' in read) throw createCheckError(read.problem)
    check = read.check
    reference = check.number
    key = getCheckKey(check)
  }
  const payerName =
    method === 'zelle' && typeof input.payerName === 'string'
      ? input.payerName.trim().slice(0, 120) || null
      : null

  return withTransaction(req, async () => {
    // The member's account row is locked first, so two sends of one report
    // at once run one after the other and the second corrects the first. Two
    // members sending one number at once meet at `claimKey`'s unique index.
    await lockRow(req, {
      collection: getPaymentOptions(payload).slugMap.users,
      id: user.id,
    })
    const existing = doc
      ? await payload.findOne({
          collection: PAYMENT_REPORTS_SLUG,
          depth: 0,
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
      throw numberTaken()
    }
    const data = {
      amount,
      // A group is left out rather than nulled: there is no check to describe.
      ...(check ? { check } : {}),
      currency: record.currency.toLowerCase() as CurrencyCode,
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
      // to confirm when they split it. A donation has no debt to be over.
      restIsDonation: doc !== null && input.restIsDonation === true,
      status: 'open' as const,
      target: target.key,
      title: `${method === 'zelle' ? `Zelle ${reference}` : `Check #${reference}`} · ${record.label}`,
    }
    // The record is marked first when the report exists, as
    // `clearRecordReport` unmarks it first.
    if (doc && existing) {
      await target.reports.mark?.({ doc, payload, report: existing.id, req })
    }
    const report = (await (
      existing
        ? payload.update({
            collection: PAYMENT_REPORTS_SLUG,
            data,
            depth: 0,
            id: existing.id,
            overrideAccess: true,
            req,
          })
        : payload.create({
            collection: PAYMENT_REPORTS_SLUG,
            data,
            depth: 0,
            overrideAccess: true,
            req,
          })
    ).catch((error: unknown) => {
      // Another member's report of the number was written meanwhile.
      throw error instanceof ValidationError &&
        error.data.errors.some(({ path }) => path === 'claimKey')
        ? numberTaken()
        : error
    })) as unknown as ReportedPayment
    if (doc && !existing) {
      await target.reports.mark?.({ doc, payload, report: report.id, req })
    }
    return report
  })
}

/**
 * Returns an open report the request may act on, under its row lock, or
 * throws the refusal.
 */
export const lockOpenReport = async ({
  id,
  mine,
  req,
}: {
  id: number | string
  /** The member withdrawing their own: anyone else's reads as not found. */
  mine?: number | string
  req: PayloadRequest
}): Promise<ReportedPayment> => {
  const report = await getReport({ id, payload: req.payload, req })
  if (
    !report ||
    (mine !== undefined && String(getId(report.member)) !== String(mine))
  ) {
    throw createRefusalError(
      404,
      'payment.refusals.reportNotFound',
      'There is nothing of yours to pay toward there.',
    )
  }
  await lockRow(req, { collection: PAYMENT_REPORTS_SLUG, id: report.id })
  const locked = (await getReport({ id, payload: req.payload, req }))!
  if (locked.status !== 'open') {
    throw createRefusalError(
      409,
      'payment.refusals.reportNotOpen',
      'That report is no longer open.',
    )
  }
  return locked
}

/**
 * Marks the record as no longer waiting for the report's money. Called
 * before the report's own write: that write locks the report's row against
 * the record's foreign key, which a save of the record already holding its
 * row checks.
 */
export const clearRecordReport = async (
  report: ReportedPayment,
  { payload, req }: Args,
): Promise<void> => {
  if (!report.doc) return
  await findReportTarget(payload, report.target)?.reports.mark?.({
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
    const report = await lockOpenReport({ id, mine: user.id, req })
    await clearRecordReport(report, { payload: req.payload, req })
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
    return updated
  })
}

/**
 * Settles a report, recording what its target wrote for it (the entry on
 * the record, or the donation the report became), the bank's payment where
 * one proved it, and who did it: a person, or the rule that allocated
 * without one. The record stops waiting.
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
  await clearRecordReport(report, { payload, req })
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
}

/**
 * Writes what a report's target writes for a payment (the payment entry, the
 * donation) with a request of its own marked as settling the report, so the
 * record's own "paid in full" hook leaves the report alone. The mark stays
 * on that request: `work` writes with the one it is given.
 */
export const allocateForReport = async <T>(
  req: PayloadRequest,
  work: (settling: PayloadRequest) => Promise<T>,
): Promise<T> => {
  const settling = isolateObjectProperty(req, 'context')
  // The proxy reads the outer context until one is set: set a copy.
  settling.context = { ...req.context, [SETTLING_REPORT]: true }
  return work(settling)
}

/**
 * Records a reported payment as received (a check in hand, a Zelle a person
 * saw arrive) on what it is for, as though a person had typed it there: the
 * record's target writes it as a person's entry (a booking's payment entry,
 * or a new donation), and the bank's payment attaches to it when the export
 * is read. Only someone who looks after what it is for may, as for an
 * allocation; `amount` corrects what the member said.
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
    const report = await lockOpenReport({ id, req })
    const target = findReportTarget(payload, report.target)
    if (!target?.allowed(req)) {
      throw createRefusalError(
        403,
        'payment.refusals.notTheirs',
        'You may not record payments there.',
      )
    }
    const received = amount ?? report.amount
    const member = getId(report.member)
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
    const written = await allocateForReport(req, (settling) =>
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
        req: settling,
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
    return (await getReport({ id, payload, req }))!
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
    const report = await lockOpenReport({ id, req })
    await clearRecordReport(report, { payload, req })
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
    return updated
  })
}

/**
 * The slug of the task that settles a report whose record was paid in full
 * another way.
 */
export const SETTLE_PAID_REPORT_TASK = 'paymentSettlePaidReport'

/**
 * The job that settles an open report as paid in full. It runs after the
 * record's save commits, so the report's row is locked before the record's,
 * as on every other path that ends a report.
 */
export const settlePaidReportTask: TaskConfig<{
  input: { by?: null | string; doc: string; report: string }
  output: object
}> = {
  slug: SETTLE_PAID_REPORT_TASK,
  inputSchema: [
    { name: 'report', type: 'text', required: true },
    { name: 'doc', type: 'text', required: true },
    { name: 'by', type: 'text' },
  ],
  retries: 3,
  handler: async ({ input, req }) => {
    await withTransaction(req, async () => {
      const found = await getReport({
        id: input.report,
        payload: req.payload,
        req,
      })
      if (found?.status !== 'open') return
      const report = await lockOpenReport({ id: found.id, req })
      await settleReport({
        by: input.by ?? null,
        incomingPayment: null,
        payload: req.payload,
        report,
        req,
        rule: 'paid-in-full',
        written: { doc: input.doc },
      })
    })
    return { output: {} }
  },
}

/**
 * Returns an `afterChange` hook for a record: once the record is paid in
 * full while a report toward it is still open (paid at a front desk, typed
 * in by a person, matched through another payment), the report needs
 * nothing more and is settled as such, by a job queued with the save
 * (`settlePaidReportTask`). A settlement through the report's own target
 * names its money itself and is left to do so.
 */
export const closeReportWhenPaid =
  ({
    isPaid,
    reportOf,
  }: {
    isPaid: (doc: Record<string, unknown>) => boolean
    reportOf: (doc: Record<string, unknown>) => unknown
  }): CollectionAfterChangeHook<TypeWithID> =>
  async ({ doc, req }) => {
    const id = getId(reportOf(doc))
    if (id === undefined || !isPaid(doc) || req.context[SETTLING_REPORT]) {
      return doc
    }
    await req.payload.jobs.queue({
      input: {
        by: req.user ? String(req.user.id) : null,
        doc: String(doc.id),
        report: String(id),
      },
      overrideAccess: true,
      req,
      task: SETTLE_PAID_REPORT_TASK,
    } as never)
    return doc
  }
