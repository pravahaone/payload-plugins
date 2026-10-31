import type { Access, PayloadRequest } from 'payload'

import { hasAnyPermission } from '../access'

type Req = Pick<PayloadRequest, 'payload' | 'user'>

/**
 * Who may work the payments inbox: read what arrived, import an export,
 * confirm an allocation, keep the payer pairings. One named predicate, so
 * the endpoints and the collections ask the same thing, the site's
 * `reconcilePayments`. An allocation also takes the capability its target
 * registers (`AllocationTarget.allowed`): reconciling payments lets a person
 * see money arrive, not write a donation.
 */
export const reconcilePayments = (req: Req): boolean =>
  hasAnyPermission(req, 'reconcilePayments')

/** Collection level: those who may work the payments inbox. */
export const inboxAccess: Access = ({ req }) => reconcilePayments(req)
