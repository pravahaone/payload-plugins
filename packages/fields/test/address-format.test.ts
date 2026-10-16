import { describe, expect, it } from 'vitest'

import {
  addressFormat,
  loadAddressFormat,
  subdivisionKey,
} from '../src/react/address/format'

describe('addressFormat', () => {
  it('names the parts as the country does once its data is loaded', async () => {
    const file = await loadAddressFormat('IN')
    const india = addressFormat('IN', 'hi', file)
    expect(india.labels).toEqual({
      city: 'city',
      postalCode: 'pin',
      state: 'state',
    })
    expect(india.postalExample).toBe('110034')
    expect(india.subdivisions.find(({ key }) => key === 'WB')?.name).toBe(
      'पश्चिम बंगाल',
    )
  })

  it('names subdivisions in Latin script where the reader’s language is not there', async () => {
    const file = await loadAddressFormat('JP')
    const japan = addressFormat('JP', 'en', file)
    expect(japan.labels.state).toBe('prefecture')
    expect(japan.subdivisions.find(({ key }) => key === '13')?.name).toBe(
      'Tokyo',
    )
  })

  it('falls back to Google’s defaults before the data arrives', () => {
    expect(addressFormat('FR', 'en', undefined).labels).toEqual({
      city: 'city',
      postalCode: 'postal',
      state: 'province',
    })
  })
})

describe('subdivisionKey', () => {
  it('finds a subdivision by its code or any of its names', async () => {
    await loadAddressFormat('JP')
    expect(subdivisionKey('US', 'il')).toBe('IL')
    expect(subdivisionKey('US', 'Illinois')).toBe('IL')
    expect(subdivisionKey('JP', 'Tokyo')).toBe('13')
    expect(subdivisionKey('JP', '東京都')).toBe('13')
    expect(subdivisionKey('US', 'Atlantis')).toBeUndefined()
  })
})
