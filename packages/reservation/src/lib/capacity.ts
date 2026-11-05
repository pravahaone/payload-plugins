/**
 * Whether a party of `guestCount` fits every session it asks for: the
 * seats already held per session plus the party stay within each
 * session's capacity. Pure; the counts come from the caller's query.
 */
export const partyFits = (
  sessions: readonly { capacity: number; held: number }[],
  guestCount: number,
): boolean =>
  sessions.every((session) => session.held + guestCount <= session.capacity)
