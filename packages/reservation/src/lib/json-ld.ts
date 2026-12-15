/**
 * Builds an event as schema.org structured data. Google shows only events held
 * at a physical place on a date, so one with no `place` or no start returns
 * `null`, and a cancelled one says so rather than disappearing. The `place` is
 * a schema.org `Place` the caller builds: the venue's name where the event
 * names one, else the location's (`buildPlaceJsonLd` of the location plugin).
 * An event held away from its location names the location as `organizer`.
 */
export const buildEventJsonLd = ({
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
