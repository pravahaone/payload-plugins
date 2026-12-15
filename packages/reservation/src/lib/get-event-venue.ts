/**
 * Returns where an event is held and who organizes it: the venue when the event
 * names one, else its location. With both, the event is held away from its
 * location, which is returned as the organizer. An unpopulated location names
 * nothing.
 */
export const getEventVenue = <Place extends { name: string }>(event: {
  location?: null | number | string | Place
  venue?: null | string
}): { heldAt?: string; organizer: null | Place } => {
  const location =
    event.location && typeof event.location === 'object' ? event.location : null
  const venue = event.venue?.trim() || undefined
  return {
    heldAt: venue ?? location?.name,
    organizer: venue ? location : null,
  }
}
