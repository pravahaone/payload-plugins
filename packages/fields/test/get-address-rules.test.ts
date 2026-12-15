import { describe, expect, it } from 'vitest'

import {
  getAddressRules,
  isPostalCodeValid,
  getSubdivisionKey,
} from '../src/get-address-rules'

describe('getAddressRules', () => {
  it('reads a US address as street, city, state and ZIP, all required', () => {
    const us = getAddressRules('US')
    expect(us.parts).toEqual([
      'streetAddress',
      'locality',
      'region',
      'postalCode',
    ])
    expect(us.required).toEqual([
      'streetAddress',
      'locality',
      'region',
      'postalCode',
    ])
    expect(us.subdivisions.find(({ key }) => key === 'IL')?.name).toBe(
      'Illinois',
    )
  })

  it('has no state where the country has none', () => {
    expect(getAddressRules('GB').parts).not.toContain('region')
    expect(getAddressRules('DE').parts).toEqual([
      'streetAddress',
      'postalCode',
      'locality',
    ])
  })

  it('takes libaddressinput’s street-and-city default where none is named', () => {
    const ie = getAddressRules('IE')
    expect(ie.required).toEqual(['streetAddress', 'locality'])
    expect(ie.parts).toContain('region')
  })

  it('has a dependent locality where the country’s format has one', () => {
    expect(getAddressRules('BR').parts).toEqual([
      'streetAddress',
      'dependentLocality',
      'locality',
      'region',
      'postalCode',
    ])
    // Iran writes the street after the neighborhood.
    expect(getAddressRules('IR').parts).toEqual([
      'region',
      'locality',
      'dependentLocality',
      'streetAddress',
      'postalCode',
    ])
    expect(getAddressRules('US').parts).not.toContain('dependentLocality')
  })

  it('keeps the four common parts for a country the data does not hold', () => {
    expect(getAddressRules('ZZ').parts).toEqual([
      'streetAddress',
      'locality',
      'region',
      'postalCode',
    ])
  })
})

describe('isPostalCodeValid', () => {
  it('holds a postal code to its country’s pattern', () => {
    expect(isPostalCodeValid('US', '62701')).toBe(true)
    expect(isPostalCodeValid('US', '62701-1234')).toBe(true)
    expect(isPostalCodeValid('US', '6270')).toBe(false)
    expect(isPostalCodeValid('IN', '700001')).toBe(true)
    expect(isPostalCodeValid('IN', '62701')).toBe(false)
    expect(isPostalCodeValid('CA', 'K1A 0B1')).toBe(true)
  })

  it('reads lower case as the capitals the pattern is written in', () => {
    expect(isPostalCodeValid('GB', 'sw1a 1aa')).toBe(true)
  })

  it('leaves an empty value and a country without a pattern alone', () => {
    expect(isPostalCodeValid('US', '')).toBe(true)
    expect(isPostalCodeValid('AE', 'anything')).toBe(true)
  })
})

describe('getSubdivisionKey', () => {
  it('matches a code or the name the metadata lists, ignoring case', () => {
    expect(getSubdivisionKey('US', 'il')).toBe('IL')
    expect(getSubdivisionKey('US', 'illinois')).toBe('IL')
  })

  it('matches the name in the country’s own script where the metadata lists that', () => {
    expect(getSubdivisionKey('JP', '東京都')).toBe('13')
    expect(getSubdivisionKey('JP', 'Tokyo')).toBeUndefined()
  })
})
