import { describe, expect, it } from 'vitest'

import type { TextField, TextFieldSingleValidation } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { addressFields, addressRules } from '../src/address'
import {
  placeAddress,
  type AddressComponent,
} from '../src/client/address/place-address'
import { COUNTRY_CODES } from '../src/countries'
import { loadAddressFormat } from '../src/react/address/format'
import { enTranslations as en } from '../src/translations/languages/en'

const req = {
  payload: { config: {} },
  t: (key: string) =>
    en['payload-fields'][
      key.split(':')[1] as keyof (typeof en)['payload-fields']
    ] ?? key,
}
const state = addressFields({ defaultCountry: () => 'US' }).find(
  (field) => fieldAffectsData(field) && field.name === 'state',
) as TextField

/** A component of a place as Google's Places API (New) returns it. */
const part = (
  type: string,
  longText: string,
  shortText = longText,
): AddressComponent => ({ longText, shortText, types: [type, 'political'] })

/**
 * The state a chosen place fills in, and the server's answer when the row
 * is saved: Payload runs the field's `beforeChange` hooks, then validates.
 */
const chosen = async (components: AddressComponent[]) => {
  const place = await placeAddress(components)
  const row = { country: place.country, state: place.state }
  const value = await state.hooks!.beforeChange!.at(-1)!({
    siblingData: row,
    value: row.state,
  } as never)
  const verdict = await (state.validate as TextFieldSingleValidation)(value, {
    req,
    siblingData: { ...row, state: value },
  } as never)
  return { state: place.state, verdict }
}

describe('a place chosen in the panel’s address search', () => {
  it('fills a US state with the code Google gives', async () => {
    expect(
      await chosen([
        part('locality', 'Springfield'),
        part('administrative_area_level_1', 'California', 'CA'),
        part('country', 'United States', 'US'),
      ]),
    ).toEqual({ state: 'CA', verdict: true })
  })

  it('fills an Indian state with its code', async () => {
    expect(
      await chosen([
        part('locality', 'Kolkata'),
        part('administrative_area_level_1', 'West Bengal', 'WB'),
        part('country', 'India', 'IN'),
      ]),
    ).toEqual({ state: 'WB', verdict: true })
  })

  it('fills a Japanese prefecture Google names in English with its code', async () => {
    expect(
      await chosen([
        part('locality', 'Chiyoda City'),
        part('administrative_area_level_1', 'Tokyo'),
        part('country', 'Japan', 'JP'),
      ]),
    ).toEqual({ state: '13', verdict: true })
  })

  it('fills a Japanese prefecture Google names in Japanese with its code', async () => {
    expect(
      await chosen([
        part('locality', '千代田区'),
        part('administrative_area_level_1', '東京都'),
        part('country', '日本', 'JP'),
      ]),
    ).toEqual({ state: '13', verdict: true })
  })

  it('fills a Mexican state Google abbreviates with its code', async () => {
    expect(
      await chosen([
        part('locality', 'Guadalajara'),
        part('administrative_area_level_1', 'Jalisco', 'Jal.'),
        part('country', 'Mexico', 'MX'),
      ]),
    ).toEqual({ state: 'JAL', verdict: true })
  })

  it('fills a province where the country lists provinces and Google’s first level is a region', async () => {
    expect(
      await chosen([
        part('locality', 'Madrid'),
        part('administrative_area_level_2', 'Madrid', 'M'),
        part('administrative_area_level_1', 'Comunidad de Madrid', 'MD'),
        part('country', 'Spain', 'ES'),
      ]),
    ).toEqual({ state: 'M', verdict: true })
    expect(
      await chosen([
        part('locality', 'Milano'),
        part(
          'administrative_area_level_2',
          'Città Metropolitana di Milano',
          'MI',
        ),
        part('administrative_area_level_1', 'Lombardia'),
        part('country', 'Italy', 'IT'),
      ]),
    ).toEqual({ state: 'MI', verdict: true })
  })

  it('fills the name Google gives where the country lists no subdivisions', async () => {
    expect(
      await chosen([
        part('locality', 'Cluj-Napoca'),
        part('administrative_area_level_1', 'Cluj County', 'CJ'),
        part('country', 'Romania', 'RO'),
      ]),
    ).toEqual({ state: 'Cluj County', verdict: true })
  })

  it('keeps Google’s words where they name no listed subdivision, so the field says why', async () => {
    expect(
      await chosen([
        part('administrative_area_level_1', 'Atlantis', 'AT'),
        part('country', 'United States', 'US'),
      ]),
    ).toEqual({
      state: 'Atlantis',
      verdict: en['payload-fields'].addressStateUnknown,
    })
  })

  it('fills every listed subdivision, named by its code or any of its names, with its code', async () => {
    const listing = COUNTRY_CODES.filter(
      (code) => addressRules(code).subdivisions.length > 0,
    )
    expect(listing.length).toBeGreaterThan(40)
    const wrong: string[] = []
    for (const country of listing) {
      const file = await loadAddressFormat(country)
      for (const { key, name } of file?.sub_regions ?? []) {
        for (const text of new Set([key, ...Object.values(name)])) {
          if (!text) continue
          const result = await chosen([
            part('administrative_area_level_1', text),
            part('country', country, country),
          ])
          if (result.state !== key || result.verdict !== true) {
            wrong.push(`${country} ${text}: ${result.state}`)
          }
        }
      }
    }
    expect(wrong).toEqual([])
  })
})

describe('a state typed in the panel', () => {
  it('is taken by its name, as the save turns it into the code', async () => {
    // The panel validates the form's own values, before any save hook.
    const typed = (value: string, country: string) =>
      (state.validate as TextFieldSingleValidation)(value, {
        req,
        siblingData: { country, state: value },
      } as never)
    expect(await typed('Illinois', 'US')).toBe(true)
    expect(await typed('il', 'US')).toBe(true)
    expect(await typed('東京都', 'JP')).toBe(true)
    expect(await typed('Atlantis', 'US')).toBe(
      en['payload-fields'].addressStateUnknown,
    )
  })
})
