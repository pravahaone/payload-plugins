import type { RequestContext } from 'payload'

import { REGISTRATIONS_SLUG } from '../slugs'

/**
 * Returns the `context` key that skips a booking's own hooks: this plugin's
 * `skipRegistrationHooks` for a registration, and the `skipReservationHooks` of
 * `payload-reserve` for a stay, which this plugin's stay hooks also honor. Each
 * is set only on its own collection's writes, so a nested write never carries
 * one into the other's checks.
 */
const getSkipKey = (collection: string) =>
  collection === REGISTRATIONS_SLUG
    ? 'skipRegistrationHooks'
    : 'skipReservationHooks'

/**
 * Returns the `context` a write to `collection` passes to skip the booking's
 * own hooks.
 */
export const buildSkipHooksContext = (collection: string): RequestContext => ({
  [getSkipKey(collection)]: true,
})

/**
 * Returns whether a write to `collection` was asked to skip the booking's own
 * hooks.
 */
export const shouldSkipHooks = (
  context: RequestContext | undefined,
  collection: string,
): boolean => context?.[getSkipKey(collection)] === true
