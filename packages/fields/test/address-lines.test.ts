import { describe, expect, it } from 'vitest'

import {
  addressLines,
  formatAddressLine,
  googleMapsUrl,
} from '../src/address-maps'

describe('a printed address', () => {
  it('follows its country’s order', () => {
    expect(
      addressLines({
        city: 'Springfield',
        country: 'US',
        extendedAddress: 'Apt 4',
        postalCode: '62701',
        state: 'IL',
        streetAddress: '123 Main St',
      }),
    ).toEqual(['123 Main St', 'Apt 4', 'Springfield, IL 62701'])
    expect(
      addressLines({
        city: 'Berlin',
        country: 'DE',
        postalCode: '10117',
        streetAddress: 'Musterstraße 1',
      }),
    ).toEqual(['Musterstraße 1', '10117 Berlin'])
    expect(
      addressLines({
        city: 'Exampleton',
        country: 'GB',
        postalCode: 'ZE9 9ZZ',
        streetAddress: '12 Example Road',
      }),
    ).toEqual(['12 Example Road', 'Exampleton', 'ZE9 9ZZ'])
  })

  it('writes a state as the country’s post does', () => {
    expect(
      addressLines({
        city: 'Springfield',
        country: 'US',
        postalCode: '90001',
        state: 'CA',
        streetAddress: '1 Main St',
      }),
    ).toEqual(['1 Main St', 'Springfield, CA 90001'])
    expect(
      addressLines({
        city: 'Kolkata',
        country: 'IN',
        postalCode: '700001',
        state: 'WB',
        streetAddress: '1 Main Road',
      }),
    ).toEqual(['1 Main Road', 'Kolkata 700001', 'West Bengal'])
    expect(
      addressLines({
        country: 'JP',
        postalCode: '100-0001',
        state: '13',
        streetAddress: '1-2-3 Honcho',
      }),
    ).toEqual(['1-2-3 Honcho, 東京都', '100-0001'])
    // Hong Kong's key is the district's English name; its listed name is
    // the Chinese one, which the Latin layout does not take.
    expect(
      addressLines({
        country: 'HK',
        state: 'Kowloon',
        streetAddress: '1 Main Street',
      }),
    ).toEqual(['1 Main Street', 'Kowloon'])
  })

  it('writes a state the country does not list as it is stored', () => {
    expect(
      addressLines({
        city: 'Kolkata',
        country: 'IN',
        postalCode: '700001',
        state: 'Bengal',
        streetAddress: '1 Main Road',
      }),
    ).toEqual(['1 Main Road', 'Kolkata 700001', 'Bengal'])
  })

  it('keeps a separator only between parts that are there', () => {
    expect(
      addressLines({ city: 'Springfield', country: 'US', postalCode: '62701' }),
    ).toEqual(['Springfield 62701'])
  })

  it('prints as most countries do where it names none', () => {
    expect(
      formatAddressLine({
        city: 'Pune',
        state: 'MH',
        streetAddress: '1 Lane',
      }),
    ).toBe('1 Lane, Pune, MH')
  })

  it('searches the map for the address as its country writes it', () => {
    const url = googleMapsUrl({
      city: 'Berlin',
      country: 'DE',
      postalCode: '10117',
      streetAddress: 'Musterstraße 1',
    })
    expect(new URL(url!).searchParams.get('query')).toBe(
      'Musterstraße 1, 10117 Berlin',
    )
  })
})
