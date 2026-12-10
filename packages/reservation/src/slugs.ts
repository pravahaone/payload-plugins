import type { CollectionSlug } from 'payload'

/**
 * A stays collection's slug: its own literal where the app's generated types
 * have the collection, else any of the app's slugs (an app with `stays` off),
 * so the stays code builds in either.
 */
type StaysSlug<Slug extends string> = Slug extends CollectionSlug
  ? Slug
  : CollectionSlug

export const RESERVATIONS_SLUG = 'reservations' as StaysSlug<'reservations'>
export const STAY_ROOMS_SLUG = 'stay-rooms' as StaysSlug<'stay-rooms'>
export const STAY_TYPES_SLUG = 'stay-types' as StaysSlug<'stay-types'>
/**
 * The slug `payload-reserve` gives a room's opening hours, which the plugin
 * leaves as it is.
 */
export const STAY_SCHEDULES_SLUG = 'schedules' as StaysSlug<'schedules'>
export const EVENTS_SLUG = 'events' as const
export const REGISTRATIONS_SLUG = 'registrations' as const
export const WAIVER_SNAPSHOTS_SLUG = 'waiver-snapshots' as const
/**
 * The location plugin's collection slug, fixed: read where the app has the
 * collection and never imported, since the location plugin is optional.
 */
export const LOCATIONS_SLUG = 'locations' as const
