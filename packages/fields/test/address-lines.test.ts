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
        streetAddress: 'Unter den Linden 1',
      }),
    ).toEqual(['Unter den Linden 1', '10117 Berlin'])
    expect(
      addressLines({
        city: 'London',
        country: 'GB',
        postalCode: 'SW1A 2AA',
        streetAddress: '10 Downing St',
      }),
    ).toEqual(['10 Downing St', 'London', 'SW1A 2AA'])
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
      streetAddress: 'Unter den Linden 1',
    })
    expect(new URL(url!).searchParams.get('query')).toBe(
      'Unter den Linden 1, 10117 Berlin',
    )
  })
})
