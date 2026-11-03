/*
 * Document types of the donation module, resolved through Payload's
 * `GeneratedTypes` augmentation rather than a generated file of this
 * package: a site's `payload-types.ts` describes these collections
 * with whatever its other modules add, and the module's code must accept
 * exactly that shape. Inside this package, `dev/payload-types.ts` provides
 * the augmentation; in a site, its own generated types do; in a site
 * that has generated none, the fallbacks in `types.fallback.ts` stand in
 * (`ResolveDocument`, below).
 *
 * Types only: nothing here runs, and nothing here imports a file that does.
 */
import type { GeneratedTypes } from 'payload'

import type {
  DonationUntyped,
  RecurringDonationUntyped,
  UserUntyped,
} from './types.fallback'

/** The site's generated type for a collection, or the module's fallback where it has none. */
type ResolveDocument<Slug extends string, Fallback> = GeneratedTypes extends {
  collections: { [K in Slug]: infer Doc }
}
  ? Doc
  : Fallback

export type Donation = ResolveDocument<'donations', DonationUntyped>
/** A donor's recurring donation. */
export type RecurringDonation = ResolveDocument<
  'recurring-donations',
  RecurringDonationUntyped
>
/** The site's auth collection, as the module reads a donor: the name, the email, the processor's customer, the public id. */
export type User = ResolveDocument<'users', UserUntyped>
