import type { PaymentAccess } from './options'

/**
 * What a Pravaha site passes to `fromRoles` as `access`: the capability
 * that answers each of the plugin's permissions.
 */
export const PAYMENT_PERMISSIONS = {
  managePaymentInstructions: 'payment.managePaymentInstructions',
  reconcilePayments: 'payment.reconcilePayments',
} as const satisfies Record<keyof PaymentAccess, string>
