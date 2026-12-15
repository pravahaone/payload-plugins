import { beforeAll, describe, expect, it } from 'vitest'

import {
  getAddressFormat,
  loadAddressFormat,
  getSubdivisionKey,
} from '../src/react/address/address-format'

describe('getAddressFormat', () => {
  it('names the parts as the country does once its data is loaded', async () => {
    const file = await loadAddressFormat('IN')
    const india = getAddressFormat('IN', 'hi', file)
    expect(india.labels).toEqual({
      locality: 'city',
      dependentLocality: 'suburb',
      postalCode: 'pin',
      region: 'state',
    })
    expect(india.postalExample).toBe('110034')
    expect(india.subdivisions.find(({ key }) => key === 'WB')?.name).toBe(
      'पश्चिम बंगाल',
    )
  })

  it('names subdivisions in Latin script where the reader’s language is not there', async () => {
    const file = await loadAddressFormat('JP')
    const japan = getAddressFormat('JP', 'en', file)
    expect(japan.labels.region).toBe('prefecture')
    expect(japan.subdivisions.find(({ key }) => key === '13')?.name).toBe(
      'Tokyo',
    )
  })

  describe('the dependent locality', () => {
    const files = new Map<
      string,
      Awaited<ReturnType<typeof loadAddressFormat>>
    >()
    // Loaded before the timed test: the country data's import takes its
    // time while every suite runs at once.
    beforeAll(async () => {
      for (const country of ['BR', 'KR', 'IE', 'MY', 'ZA']) {
        files.set(country, await loadAddressFormat(country))
      }
    }, 60_000)

    it('is named as the country does', () => {
      const named = (country: string) =>
        getAddressFormat(country, 'en', files.get(country)).labels
          .dependentLocality
      expect(named('BR')).toBe('neighborhood')
      expect(named('KR')).toBe('district')
      expect(named('IE')).toBe('townland')
      expect(named('MY')).toBe('village_township')
      // Google's default where the country names it nothing.
      expect(named('ZA')).toBe('suburb')
    })
  })

  it('falls back to Google’s defaults before the data arrives', () => {
    expect(getAddressFormat('FR', 'en', undefined).labels).toEqual({
      locality: 'city',
      dependentLocality: 'suburb',
      postalCode: 'postal',
      region: 'province',
    })
  })
})

describe('getSubdivisionKey', () => {
  it('finds a subdivision by its code or any of its names', async () => {
    await loadAddressFormat('JP')
    expect(getSubdivisionKey('US', 'il')).toBe('IL')
    expect(getSubdivisionKey('US', 'Illinois')).toBe('IL')
    expect(getSubdivisionKey('JP', 'Tokyo')).toBe('13')
    expect(getSubdivisionKey('JP', '東京都')).toBe('13')
    expect(getSubdivisionKey('US', 'Atlantis')).toBeUndefined()
  })
})
