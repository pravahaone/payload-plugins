import { describe, expect, it } from 'vitest'

import { getEventVenue } from '../src/lib/get-event-venue'
import { buildEventJsonLd } from '../src/lib/json-ld'

/** A place as the location plugin's `buildPlaceJsonLd` makes one. */
const place = {
  '@context': 'https://schema.org',
  '@type': 'Place',
  address: { '@type': 'PostalAddress', addressLocality: 'Eastfield' },
  name: 'Community Center',
}

describe('buildEventJsonLd', () => {
  it('holds the event at its place, scheduled, in person', () => {
    const data = buildEventJsonLd({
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
      buildEventJsonLd({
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
    expect(
      buildEventJsonLd({ name: 'X', startDate: '2026-05-01', url }),
    ).toBeNull()
    expect(buildEventJsonLd({ name: 'X', place, url })).toBeNull()
  })
})

describe('an event held away from its location', () => {
  const center = { name: 'Community Center' }

  it('is held at its venue and organized by its location', () => {
    expect(getEventVenue({ location: center, venue: 'Side Hall' })).toEqual({
      heldAt: 'Side Hall',
      organizer: center,
    })
  })

  it('is held at its location, or its venue, where it names one of them', () => {
    expect(getEventVenue({ location: center, venue: ' ' })).toEqual({
      heldAt: 'Community Center',
      organizer: null,
    })
    expect(getEventVenue({ location: 7, venue: 'Side Hall' })).toEqual({
      heldAt: 'Side Hall',
      organizer: null,
    })
    expect(getEventVenue({})).toEqual({ heldAt: undefined, organizer: null })
  })

  it('names the location as the organizer in its structured data', () => {
    const organizer = {
      '@type': 'Organization',
      name: 'Community Center',
      url: 'https://example.org/en/locations/community-center',
    }
    expect(
      buildEventJsonLd({
        name: 'Spring fair',
        organizer,
        place: { '@type': 'Place', name: 'Side Hall' },
        startDate: '2026-05-01T09:00:00.000Z',
        url: 'https://example.org/en/events/spring-fair',
      }),
    ).toMatchObject({
      location: { '@type': 'Place', name: 'Side Hall' },
      organizer,
    })
  })
})
