/**
 * Whether a party of `guestCount` fits every session it asks for: the
 * seats already held per session plus the party stay within each
 * session's capacity. A session with no capacity, at an event that takes
 * no registrations, sets no limit. Pure; the counts come from the
 * caller's query.
 */
export const partyFits = (
  sessions: readonly { capacity: null | number; held: number }[],
  guestCount: number,
): boolean =>
  sessions.every(
    (session) =>
      session.capacity === null ||
      session.held + guestCount <= session.capacity,
  )
