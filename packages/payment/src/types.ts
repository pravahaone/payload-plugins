/*
 * Document types of the payment module, resolved through Payload's
 * `GeneratedTypes` augmentation: the site's generated types where it has
 * them (`dev/payload-types.ts` inside this package), the fallbacks in
 * `types.fallback.ts` where not. Types only: nothing here runs.
 */
import type { GeneratedTypes } from 'payload'

import type {
  IncomingPaymentUntyped,
  PayerPairingUntyped,
  PaymentInstructionUntyped,
  PaymentReportUntyped,
  UserUntyped,
} from './types.fallback'

type ResolveDocument<Slug extends string, Fallback> = GeneratedTypes extends {
  collections: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

type ResolveGlobal<Slug extends string, Fallback> = GeneratedTypes extends {
  globals: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

/** A payment in the inbox, waiting to be allocated. */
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
/** The `payment-instructions` global: the ways to pay a site publishes. */
export type PaymentInstructions = ResolveGlobal<
  'payment-instructions',
  PaymentInstructionUntyped
>
/**
 * An account of the app's auth collection, as the plugin reads it: the
 * processor's customer, and the name and email a payer is matched by.
 */
export type User = ResolveDocument<'users', UserUntyped>
