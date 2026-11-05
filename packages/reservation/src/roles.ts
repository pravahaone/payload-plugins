import type { ReservationAccess } from './options'

/**
 * What a Pravaha site passes to `fromRoles` as `access`: the capability
 * that answers each of the module's permissions.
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

/** The permissions a site answers by location: `fromRoles(RESERVATION_PERMISSIONS, { byLocation: RESERVATION_LOCATION_PERMISSIONS })`. */
export const RESERVATION_LOCATION_PERMISSIONS = [
  'coordinateEventsAt',
  'coordinateStaysAt',
  'checkInGuestsAt',
] as const satisfies readonly (keyof ReservationAccess)[]
