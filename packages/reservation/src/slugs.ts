export const RESERVATIONS_SLUG = 'reservations' as const
export const STAY_ROOMS_SLUG = 'stay-rooms' as const
export const STAY_TYPES_SLUG = 'stay-types' as const
/** The stays plugin's own slug for a room's opening hours, which it is left to keep. */
export const STAY_SCHEDULES_SLUG = 'schedules' as const
export const EVENTS_SLUG = 'events' as const
export const REGISTRATIONS_SLUG = 'registrations' as const
export const WAIVER_SNAPSHOTS_SLUG = 'waiver-snapshots' as const
/**
 * The location plugin's collection, by its fixed slug: read where the site
 * has it, never imported, since the plugin is optional.
 */
export const LOCATIONS_SLUG = 'locations' as const
