import { TZDate } from '@date-fns/tz'
import { addBusinessDays } from 'date-fns'

import {
  APIError,
  type Payload,
  type PayloadRequest,
  type TaskConfig,
} from 'payload'

import { getId, getReaderTimezone } from '@pravahaone/shared'
import { withTransaction } from '@pravahaone/shared/payload'

import { sendReportNotFoundEmail } from '../email/report-not-found'
import type { ReportedPayment } from '../inbox/registry'
import { getPaymentOptions } from '../options'
import { INCOMING_PAYMENTS_SLUG, PAYMENT_REPORTS_SLUG } from '../slugs'
import { lockOpenReport, clearRecordReport } from './reports'

const DAY = 24 * 60 * 60 * 1000

/**
 * Returns the instant `days` business days, Monday to Friday in `timeZone`,
 * after `from`, at the clock time `from` shows there: counted on the zone's
 * calendar, so a change of the clocks moves no day. A bank holiday counts as
 * a business day.
 */
export const addBusinessDaysInZone = (
  from: Date,
  days: number,
  timeZone = 'UTC',
): Date => new Date(addBusinessDays(new TZDate(from, timeZone), days).getTime())

/**
 * Returns when the wait for a report starts: when the member made it or last
 * corrected it.
 */
const getReportedAt = (report: ReportedPayment): Date =>
  new Date(report.reportedAt ?? report.createdAt ?? Date.now())

/**
 * Returns whether money that could be the report's is waiting in the inbox
 * for a person: a Zelle of its amount and currency, not yet allocated,
 * received between a week before the report was made or corrected and the
 * day it fell due. Some banks show their sender a number the statement
 * never prints, so an unmatched number is not yet money missing while such a
 * payment waits; the inbox offers the report on it. A payment that came
 * after the report fell due is someone else's, and holds nothing.
 */
const waitingInInbox = async ({
  due,
  payload,
  report,
  req,
}: {
  due: Date
  payload: Payload
  report: ReportedPayment
  req: PayloadRequest
}): Promise<boolean> => {
  const since = getReportedAt(report).getTime() - 7 * DAY
  const { totalDocs } = await payload.count({
    collection: INCOMING_PAYMENTS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { status: { in: ['unmatched', 'suggested'] } },
        { kind: { equals: 'payment' } },
        { method: { equals: report.method } },
        { currency: { equals: report.currency } },
        { amount: { equals: report.amount } },
        { receivedAt: { greater_than_equal: new Date(since).toISOString() } },
        { receivedAt: { less_than_equal: due.toISOString() } },
      ],
    },
  })
  return totalDocs > 0
}

/**
 * Flags the Zelle reports the bank feed should have shown by now and has
 * not: open, `bank.unfoundAfterBusinessDays` business days in the app's
 * time zone since the member made or last corrected it (`reportedAt`), with
 * the feed having shown money that arrived after that, so it was reading. A
 * report whose amount waits unmatched in the inbox is left for the person
 * the inbox offers it to.
 *
 * Each flagged report is marked `notFoundAt`, its record owes again, and its
 * member is emailed to check the number. The report stays open: a payment
 * that turns up later still settles it, a corrected number is looked for
 * again, and staff may still match or close it. A check is never flagged,
 * since its number is on no deposit line. Without a feed nothing is flagged,
 * since an export is read only when a person imports it.
 */
export const flagUnfoundReports = async ({
  now = new Date(),
  payload,
  req,
}: {
  now?: Date
  payload: Payload
  req: PayloadRequest
}): Promise<(number | string)[]> => {
  const feed = getPaymentOptions(payload).bank.feed
  if (!feed) return []
  const latest = await payload.findOne({
    collection: INCOMING_PAYMENTS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
    sort: '-receivedAt',
    where: { source: { equals: feed.key } },
  })
  const shownUntil = (latest as null | { receivedAt?: string })?.receivedAt
  if (!shownUntil) return []

  const { docs } = await payload.find({
    collection: PAYMENT_REPORTS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: {
      and: [
        { status: { equals: 'open' } },
        { method: { equals: 'zelle' } },
        { notFoundAt: { exists: false } },
      ],
    },
  })
  const zone = getReaderTimezone(payload, null)
  const businessDays = getPaymentOptions(payload).bank.unfoundAfterBusinessDays
  const users = getPaymentOptions(payload).slugMap.users
  const flagged: (number | string)[] = []
  for (const candidate of docs as unknown as ReportedPayment[]) {
    const due = addBusinessDaysInZone(
      getReportedAt(candidate),
      businessDays,
      zone,
    )
    if (due > now || new Date(shownUntil) < due) continue
    if (await waitingInInbox({ due, payload, report: candidate, req })) continue
    try {
      // The member is asked in the same write as the mark: a mail that
      // cannot be sent or queued leaves the report for the next run.
      const report = await withTransaction(req, async () => {
        const open = await lockOpenReport({ id: candidate.id, req })
        if (open.notFoundAt) return null
        await clearRecordReport(open, { payload, req })
        const updated = (await payload.update({
          collection: PAYMENT_REPORTS_SLUG,
          data: { notFoundAt: now.toISOString() },
          depth: 0,
          id: open.id,
          overrideAccess: true,
          req,
        })) as unknown as ReportedPayment
        const member = (await payload
          .findByID({
            collection: users,
            depth: 0,
            id: getId(updated.member),
            overrideAccess: true,
            req,
          })
          .catch(() => null)) as null | {
          email?: null | string
          preferredLocale?: null | string
        }
        if (member?.email) {
          await sendReportNotFoundEmail({
            locale: member.preferredLocale,
            payload,
            report: updated,
            req,
            to: member.email,
          })
        }
        return updated
      })
      if (report) flagged.push(report.id)
    } catch (error) {
      // Settled, withdrawn or closed meanwhile: nothing to flag.
      if (error instanceof APIError && [404, 409].includes(error.status)) {
        continue
      }
      payload.logger.error({
        err: error,
        msg: 'payment: a reported payment the bank has not shown was not flagged; the next run tries again',
        reportId: String(candidate.id),
      })
    }
  }
  return flagged
}

/** The job that flags the reports the bank feed has not shown. */
const FLAG_UNFOUND_REPORTS_TASK = 'paymentFlagUnfoundReports'

/**
 * Returns the job that flags, on its schedule (`bank.schedule.flagUnfound`,
 * daily by default), the reported Zelle payments the bank feed has not shown
 * in time.
 */
export const flagUnfoundReportsTask = (
  cron: string,
): TaskConfig<{
  input: Record<string, never>
  output: { flagged: number }
}> => ({
  slug: FLAG_UNFOUND_REPORTS_TASK,
  inputSchema: [],
  outputSchema: [{ name: 'flagged', type: 'number' }],
  retries: 1,
  schedule: [{ cron, queue: 'default' }],
  handler: async ({ req }) => ({
    output: {
      flagged: (await flagUnfoundReports({ payload: req.payload, req })).length,
    },
  }),
})
