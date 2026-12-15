import type { PaymentAccess } from './options'

/**
 * The capability name for each of the plugin's permissions, for an app that
 * grants access by role.
 */
export const PAYMENT_PERMISSIONS = {
  managePaymentInstructions: 'payment.managePaymentInstructions',
  reconcilePayments: 'payment.reconcilePayments',
} as const satisfies Record<keyof PaymentAccess, string>
