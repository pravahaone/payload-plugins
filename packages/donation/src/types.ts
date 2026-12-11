import type { ResolveDocument } from '@pravahaone/shared/payload'

import type {
  DonationUntyped,
  RecurringDonationUntyped,
  UserUntyped,
} from './types.fallback'

/**
 * A donation as the app's generated types describe it, with whatever its
 * other plugins add, or the plugin's own type where the app has generated
 * none.
 */
export type Donation = ResolveDocument<'donations', DonationUntyped>
/** A donor's recurring donation. */
export type RecurringDonation = ResolveDocument<
  'recurring-donations',
  RecurringDonationUntyped
>
/**
 * An account of the app's auth collection, as the plugin reads a donor: the
 * name, the email, the processor's customer and the public id.
 */
export type User = ResolveDocument<'users', UserUntyped>
