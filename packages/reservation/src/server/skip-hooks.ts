import type { RequestContext } from 'payload'

import { REGISTRATIONS_SLUG } from '../slugs'

/**
 * The context key that passes a booking's own hooks by: a registration's
 * are this plugin's (`skipRegistrationHooks`), a stay's are the stays
 * plugin's (`skipReservationHooks`), which this plugin's stay hooks honor
 * as well. Each is set only on its own collection's writes, so a nested
 * write never carries one into the other's checks.
 */
const skipKeyOf = (collection: string) =>
  collection === REGISTRATIONS_SLUG
    ? 'skipRegistrationHooks'
    : 'skipReservationHooks'

/** The context a write to `collection` passes to go by the booking's own hooks. */
export const skippingHooksOf = (collection: string): RequestContext => ({
  [skipKeyOf(collection)]: true,
})

/**
 * Returns whether a write to `collection` was asked to skip the booking's own
 * hooks.
 */
export const skipsHooks = (
  context: RequestContext | undefined,
  collection: string,
): boolean => context?.[skipKeyOf(collection)] === true
