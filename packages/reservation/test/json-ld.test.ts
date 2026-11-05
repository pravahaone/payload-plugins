import { describe, expect, it } from 'vitest'

import { eventJsonLd } from '../src/lib/json-ld'

/** A place as the location plugin's `placeJsonLd` makes one. */
const place = {
  '@context': 'https://schema.org',
  '@type': 'Place',
  address: { '@type': 'PostalAddress', addressLocality: 'Eastfield' },
  name: 'Community Center',
}

describe('eventJsonLd', () => {
  it('holds the event at its place, scheduled, in person', () => {
    const data = eventJsonLd({
      endDate: '2026-05-02T18:00:00.000Z',
      place,
      name: 'Spring fair',
      startDate: '2026-05-01T09:00:00.000Z',
      url: 'https://example.org/en/events/spring-fair',
    })
    expect(data).toMatchObject({
      '@type': 'Event',
      endDate: '2026-05-02T18:00:00.000Z',
      eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
      eventStatus: 'https://schema.org/EventScheduled',
      location: {
        '@type': 'Place',
        address: { addressLocality: 'Eastfield' },
        name: 'Community Center',
      },
      startDate: '2026-05-01T09:00:00.000Z',
    })
    expect(data?.location).not.toHaveProperty('@context')
    expect(data?.location).not.toHaveProperty('url')
  })

  it('says a called-off event is cancelled', () => {
    expect(
      eventJsonLd({
        cancelled: true,
        place,
        name: 'Spring fair',
        startDate: '2026-05-01T09:00:00.000Z',
        url: 'https://example.org/en/events/spring-fair',
      })?.eventStatus,
    ).toBe('https://schema.org/EventCancelled')
  })

  it('gives nothing for an event with no place or no date', () => {
    const url = 'https://example.org/en/events/x'
    expect(eventJsonLd({ name: 'X', startDate: '2026-05-01', url })).toBeNull()
    expect(eventJsonLd({ name: 'X', place, url })).toBeNull()
  })
})
