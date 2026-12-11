export { RESERVATION_PLUGIN_SLUG, reservationPlugin } from './plugin'
export { RESERVATION_PATHS } from './lib/routes'
export type { ReservationOptions } from './options'
export {
  EVENTS_SLUG,
  RESERVATIONS_SLUG,
  REGISTRATIONS_SLUG,
  STAY_ROOMS_SLUG,
  STAY_TYPES_SLUG,
  WAIVER_SNAPSHOTS_SLUG,
} from './slugs'
export {
  reservationGendersOf,
  reservationOptions,
  type AppleWalletOptions,
  type BookablePerson,
  type Permission,
  type GoogleWalletOptions,
  type Recipients,
  type RelatedPeople,
  type ReservationAccess,
  type ResolvedReservationOptions,
  type ScopedPermission,
} from './options'
export {
  RESERVATION_PERMISSIONS,
  RESERVATION_LOCATION_PERMISSIONS,
} from './roles'
export type * from './types'
