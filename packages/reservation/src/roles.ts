import type { ReservationAccess } from './options'

/**
 * The capability that answers each of the plugin's permissions, for an app that
 * grants access by role.
 */
export const RESERVATION_PERMISSIONS = {
  manageBookings: 'reservation.manageBookings',
  confirmStays: 'reservation.confirmStays',
  coordinateEventsAt: 'reservation.coordinateEventsAt',
  coordinateStaysAt: 'reservation.coordinateStaysAt',
  manageEvents: 'reservation.manageEvents',
  manageLocations: 'location.manageLocations',
  manageStaySetup: 'reservation.manageStaySetup',
  stayWithoutCharge: 'reservation.stayWithoutCharge',
  checkInGuestsAt: 'reservation.checkInGuestsAt',
} as const satisfies Record<keyof ReservationAccess, string>

/**
 * The permissions an app answers by location, with a list of location ids
 * instead of `true`.
 */
export const RESERVATION_LOCATION_PERMISSIONS = [
  'coordinateEventsAt',
  'coordinateStaysAt',
  'checkInGuestsAt',
] as const satisfies readonly (keyof ReservationAccess)[]
