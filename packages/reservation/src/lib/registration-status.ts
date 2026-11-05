/**
 * A registration's states. `pending` is a registration that waits on something
 * other than capacity (settlement, once pricing lands); `confirmed` holds
 * its seats; `waitlisted` holds none and is promoted when a cancellation
 * opens capacity, in order of arrival; `cancelled` is final for the guest
 * and reopens on a new request; `attended` follows the desk's check-in
 * rows, never a hand edit.
 */
export const REGISTRATION_STATUSES = [
  'pending',
  'confirmed',
  'waitlisted',
  'cancelled',
  'attended',
] as const

export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number]

/** The statuses that hold seats against a session's capacity. */
export const SEAT_HOLDING_STATUSES: readonly RegistrationStatus[] = [
  'confirmed',
  'attended',
]

/** The statuses a guest may still cancel from. */
export const CANCELLABLE_STATUSES: readonly RegistrationStatus[] = [
  'pending',
  'confirmed',
  'waitlisted',
]
