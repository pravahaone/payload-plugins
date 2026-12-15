import { describe, expect, it } from 'vitest'

import {
  formatPostalAddressLines,
  formatAddressLine,
  buildGoogleMapsUrl,
  buildOpenStreetMapUrl,
} from '../src/address-maps'

describe('a printed address', () => {
  it('follows its country’s order', () => {
    expect(
      formatPostalAddressLines({
        locality: 'Springfield',
        country: 'US',
        extendedAddress: 'Apt 4',
        postalCode: '62701',
        region: 'IL',
        streetAddress: '123 Main St',
      }),
    ).toEqual(['123 Main St', 'Apt 4', 'Springfield, IL 62701'])
    expect(
      formatPostalAddressLines({
        locality: 'Berlin',
        country: 'DE',
        postalCode: '10117',
        streetAddress: 'Musterstraße 1',
      }),
    ).toEqual(['Musterstraße 1', '10117 Berlin'])
    expect(
      formatPostalAddressLines({
        locality: 'Exampleton',
        country: 'GB',
        postalCode: 'ZE9 9ZZ',
        streetAddress: '12 Example Road',
      }),
    ).toEqual(['12 Example Road', 'Exampleton', 'ZE9 9ZZ'])
  })

  it('writes a state as the country’s post does', () => {
    expect(
      formatPostalAddressLines({
        locality: 'Springfield',
        country: 'US',
        postalCode: '90001',
        region: 'CA',
        streetAddress: '1 Main St',
      }),
    ).toEqual(['1 Main St', 'Springfield, CA 90001'])
    expect(
      formatPostalAddressLines({
        locality: 'Kolkata',
        country: 'IN',
        postalCode: '700001',
        region: 'WB',
        streetAddress: '1 Main Road',
      }),
    ).toEqual(['1 Main Road', 'Kolkata 700001', 'West Bengal'])
    expect(
      formatPostalAddressLines({
        country: 'JP',
        postalCode: '100-0001',
        region: '13',
        streetAddress: '1-2-3 Honcho',
      }),
    ).toEqual(['1-2-3 Honcho, 東京都', '100-0001'])
    // Hong Kong's key is the district's English name; its listed name is
    // the Chinese one, which the Latin layout does not take.
    expect(
      formatPostalAddressLines({
        country: 'HK',
        region: 'Kowloon',
        streetAddress: '1 Main Street',
      }),
    ).toEqual(['1 Main Street', 'Kowloon'])
  })

  it('prints the dependent locality where the country’s format puts it', () => {
    expect(
      formatPostalAddressLines({
        locality: 'Ciudad de México',
        country: 'MX',
        dependentLocality: 'Centro',
        postalCode: '06000',
        region: 'CMX',
        streetAddress: 'Calle 5 de Mayo 1',
      }),
    ).toEqual([
      'Calle 5 de Mayo 1',
      'Centro',
      '06000 Ciudad de México, Ciudad de México',
    ])
    expect(
      formatPostalAddressLines({
        locality: 'Makati',
        country: 'PH',
        dependentLocality: 'Poblacion',
        postalCode: '1210',
        streetAddress: '1 Main St',
      }),
    ).toEqual(['1 Main St', 'Poblacion, Makati', '1210'])
    // A country whose format has no such line leaves a stored one out.
    expect(
      formatPostalAddressLines({
        locality: 'Springfield',
        country: 'US',
        dependentLocality: 'Downtown',
        postalCode: '62701',
        region: 'IL',
        streetAddress: '123 Main St',
      }),
    ).toEqual(['123 Main St', 'Springfield, IL 62701'])
  })

  it('writes a state the country does not list as it is stored', () => {
    expect(
      formatPostalAddressLines({
        locality: 'Kolkata',
        country: 'IN',
        postalCode: '700001',
        region: 'Bengal',
        streetAddress: '1 Main Road',
      }),
    ).toEqual(['1 Main Road', 'Kolkata 700001', 'Bengal'])
  })

  it('keeps a separator only between parts that are there', () => {
    expect(
      formatPostalAddressLines({
        locality: 'Springfield',
        country: 'US',
        postalCode: '62701',
      }),
    ).toEqual(['Springfield 62701'])
  })

  it('prints as most countries do where it names none', () => {
    expect(
      formatAddressLine({
        locality: 'Pune',
        region: 'MH',
        streetAddress: '1 Lane',
      }),
    ).toBe('1 Lane, Pune, MH')
  })

  it('searches the map for the address as its country writes it', () => {
    const url = buildGoogleMapsUrl({
      locality: 'Berlin',
      country: 'DE',
      postalCode: '10117',
      streetAddress: 'Musterstraße 1',
    })
    expect(new URL(url!).searchParams.get('query')).toBe(
      'Musterstraße 1, 10117 Berlin',
    )
  })
})

describe('the recipient and organization of a printed address', () => {
  const sent = {
    locality: 'Springfield',
    country: 'US',
    organization: 'Example Organization',
    postalCode: '62701',
    recipient: 'Ada Lovelace',
    region: 'IL',
    streetAddress: '123 Main St',
  }

  it('are printed where the country’s format puts them', () => {
    expect(formatPostalAddressLines(sent)).toEqual([
      'Ada Lovelace',
      'Example Organization',
      '123 Main St',
      'Springfield, IL 62701',
    ])
    // Austria writes the organization above the person.
    expect(
      formatPostalAddressLines({
        locality: 'Wien',
        country: 'AT',
        organization: 'Example Organization',
        postalCode: '1010',
        recipient: 'Ada Lovelace',
        streetAddress: 'Musterstraße 1',
      }),
    ).toEqual([
      'Example Organization',
      'Ada Lovelace',
      'Musterstraße 1',
      '1010 Wien',
    ])
  })

  it('stay out of the one-line address a map searches', () => {
    expect(formatAddressLine(sent)).toBe('123 Main St, Springfield, IL 62701')
    expect(new URL(buildGoogleMapsUrl(sent)!).searchParams.get('query')).toBe(
      '123 Main St, Springfield, IL 62701',
    )
    expect(
      new URL(buildOpenStreetMapUrl(sent)!).searchParams.get('query'),
    ).toBe('123 Main St, Springfield, IL 62701')
  })
})

describe('an OpenStreetMap link', () => {
  const address = {
    locality: 'Berlin',
    country: 'DE',
    postalCode: '10117',
    streetAddress: 'Musterstraße 1',
  }

  it('opens the element when the row names one', () => {
    expect(
      buildOpenStreetMapUrl({
        ...address,
        latitude: 52.5,
        longitude: 13.4,
        openStreetMapId: 'way/123',
      }),
    ).toBe('https://www.openstreetmap.org/way/123')
  })

  it('marks the coordinates when the row has no element', () => {
    expect(
      buildOpenStreetMapUrl({ ...address, latitude: 52.5, longitude: 13.4 }),
    ).toBe(
      'https://www.openstreetmap.org/?mlat=52.5&mlon=13.4#map=17/52.5/13.4',
    )
    // Zero is a latitude and a longitude.
    expect(buildOpenStreetMapUrl({ latitude: 0, longitude: 0 })).toBe(
      'https://www.openstreetmap.org/?mlat=0&mlon=0#map=17/0/0',
    )
  })

  it('searches the address as its country writes it otherwise', () => {
    const url = new URL(buildOpenStreetMapUrl(address)!)
    expect(url.origin + url.pathname).toBe(
      'https://www.openstreetmap.org/search',
    )
    expect(url.searchParams.get('query')).toBe('Musterstraße 1, 10117 Berlin')
  })

  it('builds no path from an element id that is not one', () => {
    expect(
      buildOpenStreetMapUrl({ ...address, openStreetMapId: '../user/someone' }),
    ).toMatch(/^https:\/\/www\.openstreetmap\.org\/search\?/)
  })

  it('is nothing when the row has nothing to find', () => {
    expect(buildOpenStreetMapUrl({})).toBeUndefined()
  })
})
