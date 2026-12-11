import type { Access, PayloadRequest } from 'payload'

import { hasAnyPermission } from '../access'

type Req = Pick<PayloadRequest, 'payload' | 'user'>

/**
 * Returns whether the request's person may reconcile payments: read the
 * payments inbox, import a bank export, confirm an allocation and pair
 * payers, by the app's `reconcilePayments` permission. An allocation also
 * needs its target's `AllocationTarget.allowed`, so that reconciling
 * payments does not let a person write a donation.
 */
export const reconcilePayments = (req: Req): boolean =>
  hasAnyPermission(req, 'reconcilePayments')

/** Collection level: those who may reconcile payments. */
export const inboxAccess: Access = ({ req }) => reconcilePayments(req)
