import { describe, expect, it } from 'vitest'

import { COUNTRY_CODES } from '@pravahaone/payload-fields/countries'

import { storeSettings } from '../src/globals/store-settings'

/** A field of the settings global, found by its path of names. */
const fieldAt = (path: string[]) => {
  let fields = storeSettings('g').fields as unknown[]
  let found: undefined | { fields?: unknown[]; name?: string }
  for (const name of path) {
    const flat = fields.flatMap((field) => {
      const shaped = field as {
        fields?: unknown[]
        name?: string
        type: string
      }
      return shaped.type === 'row' ? (shaped.fields ?? []) : [field]
    }) as { fields?: unknown[]; name?: string }[]
    found = flat.find((field) => field.name === name)
    fields = found?.fields ?? []
  }
  return found as { options: { value: string }[] }
}

describe('the countries of the store settings', () => {
  it('are listed in the stored enum’s order, whatever names the runtime gives', () => {
    for (const path of [
      ['shippingRates', 'countries'],
      ['taxRates', 'country'],
    ]) {
      expect(fieldAt(path).options.map(({ value }) => value)).toEqual([
        ...COUNTRY_CODES,
      ])
    }
  })
})
