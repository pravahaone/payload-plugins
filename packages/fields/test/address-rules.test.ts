import { describe, expect, it } from 'vitest'

import {
  addressRules,
  isPostalCodeValid,
  subdivisionKey,
} from '../src/address-rules'

describe('addressRules', () => {
  it('reads a US address as street, city, state and ZIP, all required', () => {
    const us = addressRules('US')
    expect(us.parts).toEqual(['streetAddress', 'city', 'state', 'postalCode'])
    expect(us.required).toEqual([
      'streetAddress',
      'city',
      'state',
      'postalCode',
    ])
    expect(us.subdivisions.find(({ key }) => key === 'IL')?.name).toBe(
      'Illinois',
    )
  })

  it('has no state where the country has none', () => {
    expect(addressRules('GB').parts).not.toContain('state')
    expect(addressRules('DE').parts).toEqual([
      'streetAddress',
      'postalCode',
      'city',
    ])
  })

  it('takes libaddressinput’s street-and-city default where none is named', () => {
    const ie = addressRules('IE')
    expect(ie.required).toEqual(['streetAddress', 'city'])
    expect(ie.parts).toContain('state')
  })

  it('has a dependent locality where the country’s format has one', () => {
    expect(addressRules('BR').parts).toEqual([
      'streetAddress',
      'dependentLocality',
      'city',
      'state',
      'postalCode',
    ])
    // Iran writes the street after the neighborhood.
    expect(addressRules('IR').parts).toEqual([
      'state',
      'city',
      'dependentLocality',
      'streetAddress',
      'postalCode',
    ])
    expect(addressRules('US').parts).not.toContain('dependentLocality')
  })

  it('keeps the four common parts for a country the data does not hold', () => {
    expect(addressRules('ZZ').parts).toEqual([
      'streetAddress',
      'city',
      'state',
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

describe('subdivisionKey', () => {
  it('matches a code or the name the metadata lists, ignoring case', () => {
    expect(subdivisionKey('US', 'il')).toBe('IL')
    expect(subdivisionKey('US', 'illinois')).toBe('IL')
  })

  it('matches the name in the country’s own script where the metadata lists that', () => {
    expect(subdivisionKey('JP', '東京都')).toBe('13')
    expect(subdivisionKey('JP', 'Tokyo')).toBeUndefined()
  })
})
