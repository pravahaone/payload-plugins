import type { PayloadRequest } from 'payload'

import { matchReportToPayments } from '../inbox/inbox'
import type { ReportedPayment } from '../inbox/registry'
import { getReport, writeReport, type ReportInput } from './reports'

/**
 * Records a member's report that they paid outside the processor: a Zelle
 * with its transaction number, or a check with its number, its bank's
 * routing number, the last four digits of its account and its date, never
 * the whole account number, which could draw on it. The report is toward a
 * record of theirs (a booking, an order) for no more than it owes, or is a
 * donation.
 *
 * The report is held as a claim: the record shows it, and nothing counts it
 * as money until the bank's payment is allocated or a person receives it. A
 * number already claimed is refused, since one payment settles one thing.
 * The member's open report toward the same record is replaced, which is how
 * a mistyped number is corrected. A report made after the bank's payment
 * came in is matched with it at once: the same number from the bank's own
 * record settles it, and the same amount is offered to a person.
 */
export const reportPayment = async ({
  input,
  req,
}: {
  input: ReportInput
  req: PayloadRequest
}): Promise<ReportedPayment> => {
  const report = await writeReport({ input, req })
  const applied = await matchReportToPayments({
    payload: req.payload,
    report,
    req,
  }).catch((error: unknown) => {
    req.payload.logger.warn({
      err: error,
      msg: `payment: the report ${String(report.id)} was kept, but could not be matched with the inbox now; the next row or a person will`,
    })
    return []
  })
  if (applied.length === 0) return report
  return (
    (await getReport({ id: report.id, payload: req.payload, req })) ?? report
  )
}
