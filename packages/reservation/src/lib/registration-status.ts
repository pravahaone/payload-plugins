/**
 * A registration's statuses. `pending` waits on something other than capacity
 * (a vouch or its payment); `confirmed` holds its seats; `waitlisted` holds
 * none and is promoted when a cancellation frees capacity, oldest first where
 * its party fits; `cancelled` is final for the guest and reopens on a new
 * request; `attended` follows the check-ins, never a manual edit.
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
