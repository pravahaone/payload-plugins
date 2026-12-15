import type { ResolveDocument } from '@pravahaone/shared/payload'

import type {
  IncomingPaymentUntyped,
  PayerPairingUntyped,
  PaymentReportUntyped,
  UserUntyped,
} from './types.fallback'

/**
 * A payment in the payments inbox, as the app's generated types describe
 * it, or the plugin's own type where the app has generated none.
 */
export type IncomingPayment = ResolveDocument<
  'incoming-payments',
  IncomingPaymentUntyped
>
/** A payer remembered as a member, for the inbox to suggest. */
export type PayerPairing = ResolveDocument<
  'payer-pairings',
  PayerPairingUntyped
>
/**
 * A payment a member says they sent by Zelle or check, held until the bank
 * shows it.
 */
export type PaymentReport = ResolveDocument<
  'payment-reports',
  PaymentReportUntyped
>
/**
 * An account of the app's auth collection, as the plugin reads it: the
 * processor's customer, and the name and email a payer is matched by.
 */
export type User = ResolveDocument<'users', UserUntyped>
