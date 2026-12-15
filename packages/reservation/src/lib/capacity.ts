/**
 * Returns whether a party of `guestCount` fits every session it asks for: the
 * seats already held per session plus the party stay within each session's
 * capacity. A session with no capacity, at an event that takes no
 * registrations, sets no limit. The counts come from the caller's query.
 */
export const canSeatParty = (
  sessions: readonly { capacity: null | number; held: number }[],
  guestCount: number,
): boolean =>
  sessions.every(
    (session) =>
      session.capacity === null ||
      session.held + guestCount <= session.capacity,
  )

/**
 * Returns the seats a party takes against capacity, the registrant included:
 * every party member, or only the adults where the event does not count minors
 * (`party.countMinors`).
 */
export const countSeats = (
  event: { party?: null | { countMinors?: boolean | null } },
  party: null | readonly { ageGroup?: null | string }[] | undefined,
): number =>
  (event.party?.countMinors === false
    ? (party ?? []).filter((row) => row.ageGroup !== 'minor').length
    : (party ?? []).length) + 1
