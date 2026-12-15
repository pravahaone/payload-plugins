import { describe, expect, it } from 'vitest'

import { buildPlaceJsonLd } from '../src/lib/json-ld'

describe('buildPlaceJsonLd', () => {
  it('describes the place with the primary phone, the map and the address parts that are set', () => {
    const data = buildPlaceJsonLd({
      address: {
        locality: 'Eastfield',
        googleMapsPlaceId: 'ChIJ123',
        region: 'OH',
        streetAddress: '1 Main St',
      },
      image: 'https://example.test/hero.jpg',
      name: 'Community Center',
      phones: [
        { isPrimary: false, number: '+16145550100' },
        { isPrimary: true, number: '+16145550101' },
      ],
      url: 'https://example.test/en/locations/community-center',
    })
    expect(data['@type']).toBe('Place')
    expect(data.telephone).toBe('+16145550101')
    expect(data.image).toBe('https://example.test/hero.jpg')
    expect(String(data.hasMap)).toContain('query_place_id=ChIJ123')
    expect(data.address).toEqual({
      '@type': 'PostalAddress',
      addressLocality: 'Eastfield',
      addressRegion: 'OH',
      streetAddress: '1 Main St',
    })
  })

  it('leaves out what is not set', () => {
    const data = buildPlaceJsonLd({
      name: 'Bare',
      url: 'https://example.test/x',
    })
    expect(Object.keys(data).sort()).toEqual([
      '@context',
      '@type',
      'name',
      'url',
    ])
  })
})

describe('what every app needs of a place', () => {
  it('carries the other name, the larger place, the hours and the coordinates when set', () => {
    const data = buildPlaceJsonLd({
      address: { locality: 'Eastfield', latitude: 50.5, longitude: 3.25 },
      alternateName: 'the main hall',
      containedInPlace: 'Old Town',
      hours: [
        { closes: '20:00', days: ['Monday', 'Tuesday'], opens: '09:00' },
        { days: ['Sunday'], note: 'By appointment' },
      ],
      name: 'Larkmoor Community Hall',
      url: 'https://example.org/en/locations/larkmoor',
    })
    expect(data.alternateName).toBe('the main hall')
    expect(data.containedInPlace).toEqual({
      '@type': 'Place',
      name: 'Old Town',
    })
    expect(data.geo).toEqual({
      '@type': 'GeoCoordinates',
      latitude: 50.5,
      longitude: 3.25,
    })
    // A row without both times is for the page, not the data.
    expect(data.openingHoursSpecification).toEqual([
      {
        '@type': 'OpeningHoursSpecification',
        closes: '20:00',
        dayOfWeek: ['Monday', 'Tuesday'],
        opens: '09:00',
      },
    ])
  })

  it('leaves them out otherwise', () => {
    const data = buildPlaceJsonLd({
      name: 'Office',
      url: 'https://example.org/o',
    })
    for (const key of [
      'alternateName',
      'containedInPlace',
      'geo',
      'openingHoursSpecification',
    ]) {
      expect(data).not.toHaveProperty(key)
    }
  })
})
