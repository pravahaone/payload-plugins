/**
 * An event as schema.org structured data, for an event held at a place:
 * Google shows events only when they are bookable by the public and held
 * at a physical location on a date, so one with no location or no start
 * gets nothing, and a cancelled one says so rather than disappearing. The
 * place is a schema.org `Place` the caller makes: the venue's name where
 * the event names one, else the location's own (`placeJsonLd` of the
 * location plugin). An event held away from its location names the
 * location as its `organizer`.
 */
export const eventJsonLd = ({
  cancelled,
  endDate,
  image,
  name,
  organizer,
  place,
  startDate,
  url,
}: {
  cancelled?: boolean | null
  endDate?: null | string
  image?: null | string
  name: string
  /**
   * Who organizes it: a schema.org `Organization`, with its name and, where
   * it has a page, its URL.
   */
  organizer?: null | Record<string, unknown>
  place?: null | Record<string, unknown>
  startDate?: null | string
  url: string
}): null | Record<string, unknown> => {
  if (!place || !startDate) return null
  const { '@context': _context, ...where } = place
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    eventStatus: cancelled
      ? 'https://schema.org/EventCancelled'
      : 'https://schema.org/EventScheduled',
    location: where,
    name,
    startDate,
    url,
    ...(endDate ? { endDate } : {}),
    ...(organizer ? { organizer } : {}),
    ...(image ? { image: [image] } : {}),
  }
}
