import type { Access, FieldAccess, PayloadRequest, Where } from 'payload'

import { reconcilePayments } from '../inbox/access'
import { allocationTargetsOf, type AllocationTarget } from '../inbox/registry'

type Req = Pick<PayloadRequest, 'payload' | 'user'>

/** The targets that take reports and whose records the signed-in person looks after. */
const reportTargetsFor = (req: Req): AllocationTarget[] =>
  req.user
    ? allocationTargetsOf(req.payload).filter(
        (target) => target.reports && target.allowed(req),
      )
    : []

/**
 * Who may act on a report as staff: whoever works the payments inbox, or
 * whoever looks after what the report is for (`AllocationTarget.allowed`),
 * since recording a check on a booking is what they may do on the booking.
 */
export const looksAfterReport = (req: Req, target: string): boolean =>
  reconcilePayments(req) ||
  reportTargetsFor(req).some((candidate) => candidate.key === target)

/** Staff of reports, for a field a member never reads: the inbox, or a module's records. */
export const reportsStaff: FieldAccess = ({ req }) =>
  Boolean(req.user) &&
  (reconcilePayments(req) || reportTargetsFor(req).length > 0)

/**
 * A member reads their own reports; whoever works the inbox reads every
 * one, and whoever looks after a module's records reads the reports made
 * toward them. Nobody writes one through the collection's own API: a
 * report is made, withdrawn, received and closed through its endpoints.
 */
export const reportsReadAccess: Access = ({ req }) => {
  if (!req.user) return false
  if (reconcilePayments(req)) return true
  const own: Where = { member: { equals: req.user.id } }
  const keys = reportTargetsFor(req).map((target) => target.key)
  return keys.length > 0 ? { or: [own, { target: { in: keys } }] } : own
}
