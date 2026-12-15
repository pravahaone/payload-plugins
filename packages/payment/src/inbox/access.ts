import { hasAnyPermission } from '../access'
import type { Permission } from '../options'

/**
 * Returns whether the request's person may reconcile payments: read the
 * payments inbox, import a bank export, confirm an allocation and pair
 * payers, by the app's `reconcilePayments` permission. An allocation also
 * needs its target's `AllocationTarget.allowed`, so that reconciling
 * payments does not let a person write a donation.
 */
export const canReconcilePayments: Permission = ({ req }) =>
  hasAnyPermission(req, 'reconcilePayments')
