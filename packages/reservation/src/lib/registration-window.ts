/**
 * Returns whether an event takes registrations at `now` (milliseconds) by its
 * switch and its dates: `registrationOpen` not off, `registrationOpensAt`
 * passed and `registrationClosesAt` still ahead, each where it is set.
 */
export const isWithinRegistrationWindow = (
  event: {
    registrationClosesAt?: null | string
    registrationOpen?: boolean | null
    registrationOpensAt?: null | string
  },
  now: number,
): boolean =>
  event.registrationOpen !== false &&
  (!event.registrationOpensAt ||
    Date.parse(event.registrationOpensAt) <= now) &&
  (!event.registrationClosesAt || Date.parse(event.registrationClosesAt) > now)

/**
 * Returns whether an event's registration has closed at `now` (milliseconds):
 * its switch is off or `registrationClosesAt` has passed. One that has yet to
 * open is not closed.
 */
export const hasRegistrationClosed = (
  event: {
    registrationClosesAt?: null | string
    registrationOpen?: boolean | null
  },
  now: number,
): boolean =>
  !isWithinRegistrationWindow({ ...event, registrationOpensAt: null }, now)
