import type { Access, FieldAccess, PayloadRequest, Where } from 'payload'

import { canReconcilePayments } from '../inbox/access'
import { getAllocationTargets, type AllocationTarget } from '../inbox/registry'

type Req = Pick<PayloadRequest, 'payload' | 'user'>

/** Returns the report-taking targets whose records the person looks after. */
const getReportTargets = (req: Req): AllocationTarget[] =>
  req.user
    ? getAllocationTargets(req.payload).filter(
        (target) => target.reports && target.allowed(req),
      )
    : []

/**
 * Returns whether the request's person may act on a report as staff:
 * whoever works the payments inbox, or whoever looks after what the report
 * is for (`AllocationTarget.allowed`), since recording a check on a booking
 * is what they may do on the booking.
 */
export const canActOnReport = (req: Req, target: string): boolean =>
  canReconcilePayments({ req }) ||
  getReportTargets(req).some((candidate) => candidate.key === target)

/**
 * The field access of a report field a member never reads: whoever works
 * the payments inbox, or whoever looks after a target that takes reports.
 */
export const canReadReportsField: FieldAccess = ({ req }) =>
  Boolean(req.user) &&
  (canReconcilePayments({ req }) || getReportTargets(req).length > 0)

/**
 * The read access of the `payment-reports` collection: a member reads their
 * own reports, whoever works the payments inbox reads every one, and
 * whoever looks after a target's records reads the reports made toward it.
 * Nobody writes one through the collection's own API: a report is made,
 * withdrawn, received and closed through its endpoints.
 */
export const canReadReports: Access = ({ req }) => {
  if (!req.user) return false
  if (canReconcilePayments({ req })) return true
  const own: Where = { member: { equals: req.user.id } }
  const keys = getReportTargets(req).map((target) => target.key)
  return keys.length > 0 ? { or: [own, { target: { in: keys } }] } : own
}
