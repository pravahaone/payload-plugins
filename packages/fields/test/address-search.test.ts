import { beforeAll, describe, expect, it } from 'vitest'

import type { TextField, TextFieldSingleValidation } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { addressFields, getAddressRules } from '../src/address'
import {
  getPlaceAddress,
  buildPlaceRowValues,
  type AddressComponent,
} from '../src/client/address/get-place-address'
import { COUNTRY_CODES } from '../src/countries'
import { loadAddressFormat } from '../src/react/address/address-format'
import { enTranslations as en } from '../src/translations/languages/en'

const req = {
  payload: { config: {} },
  t: (key: string) =>
    en['payload-fields'][
      key.split(':')[1] as keyof (typeof en)['payload-fields']
    ] ?? key,
}
const state = addressFields({ defaultCountry: () => 'US' }).find(
  (field) => fieldAffectsData(field) && field.name === 'region',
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
  const place = await getPlaceAddress(components)
  const row = { country: place.country, region: place.region }
  const value = await state.hooks!.beforeChange!.at(-1)!({
    siblingData: row,
    value: row.region,
  } as never)
  const verdict = await (state.validate as TextFieldSingleValidation)(value, {
    req,
    siblingData: { ...row, region: value },
  } as never)
  return { region: place.region, verdict }
}

describe('a place chosen in the panel’s address search', () => {
  it('fills a US state with the code Google gives', async () => {
    expect(
      await chosen([
        part('locality', 'Springfield'),
        part('administrative_area_level_1', 'California', 'CA'),
        part('country', 'United States', 'US'),
      ]),
    ).toEqual({ region: 'CA', verdict: true })
  })

  it('fills an Indian state with its code', async () => {
    expect(
      await chosen([
        part('locality', 'Kolkata'),
        part('administrative_area_level_1', 'West Bengal', 'WB'),
        part('country', 'India', 'IN'),
      ]),
    ).toEqual({ region: 'WB', verdict: true })
  })

  it('fills a Japanese prefecture Google names in English with its code', async () => {
    expect(
      await chosen([
        part('locality', 'Chiyoda City'),
        part('administrative_area_level_1', 'Tokyo'),
        part('country', 'Japan', 'JP'),
      ]),
    ).toEqual({ region: '13', verdict: true })
  })

  it('fills a Japanese prefecture Google names in Japanese with its code', async () => {
    expect(
      await chosen([
        part('locality', '千代田区'),
        part('administrative_area_level_1', '東京都'),
        part('country', '日本', 'JP'),
      ]),
    ).toEqual({ region: '13', verdict: true })
  })

  it('fills a Mexican state Google abbreviates with its code', async () => {
    expect(
      await chosen([
        part('locality', 'Guadalajara'),
        part('administrative_area_level_1', 'Jalisco', 'Jal.'),
        part('country', 'Mexico', 'MX'),
      ]),
    ).toEqual({ region: 'JAL', verdict: true })
  })

  it('fills a province where the country lists provinces and Google’s first level is a region', async () => {
    expect(
      await chosen([
        part('locality', 'Madrid'),
        part('administrative_area_level_2', 'Madrid', 'M'),
        part('administrative_area_level_1', 'Comunidad de Madrid', 'MD'),
        part('country', 'Spain', 'ES'),
      ]),
    ).toEqual({ region: 'M', verdict: true })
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
    ).toEqual({ region: 'MI', verdict: true })
  })

  it('fills the name Google gives where the country lists no subdivisions', async () => {
    expect(
      await chosen([
        part('locality', 'Cluj-Napoca'),
        part('administrative_area_level_1', 'Cluj County', 'CJ'),
        part('country', 'Romania', 'RO'),
      ]),
    ).toEqual({ region: 'Cluj County', verdict: true })
  })

  it('keeps Google’s words where they name no listed subdivision, so the field says why', async () => {
    expect(
      await chosen([
        part('administrative_area_level_1', 'Atlantis', 'AT'),
        part('country', 'United States', 'US'),
      ]),
    ).toEqual({
      region: 'Atlantis',
      verdict: en['payload-fields'].addressStateUnknown,
    })
  })

  const listing = COUNTRY_CODES.filter(
    (code) => getAddressRules(code).subdivisions.length > 0,
  )
  const files = new Map<string, Awaited<ReturnType<typeof loadAddressFormat>>>()
  // Every listed country's data, loaded before the timed test.
  beforeAll(async () => {
    for (const country of listing) {
      files.set(country, await loadAddressFormat(country))
    }
  }, 60_000)

  // Every name of every listed subdivision, several thousand searches: more
  // than five seconds while every suite runs at once.
  it(
    'fills every listed subdivision, named by its code or any of its names, with its code',
    { timeout: 30_000 },
    async () => {
      expect(listing.length).toBeGreaterThan(40)
      const wrong: string[] = []
      for (const country of listing) {
        const file = files.get(country)
        for (const { key, name } of file?.sub_regions ?? []) {
          for (const text of new Set([key, ...Object.values(name)])) {
            if (!text) continue
            const result = await chosen([
              part('administrative_area_level_1', text),
              part('country', country, country),
            ])
            if (result.region !== key || result.verdict !== true) {
              wrong.push(`${country} ${text}: ${result.region}`)
            }
          }
        }
      }
      expect(wrong).toEqual([])
    },
  )
})

describe('the dependent locality of a place chosen in the panel’s search', () => {
  it('is Google’s sublocality where the country’s address has the line', async () => {
    const place = await getPlaceAddress([
      part('sublocality_level_1', 'Centro'),
      part('locality', 'Ciudad de México'),
      part('country', 'Mexico', 'MX'),
    ])
    expect(place.dependentLocality).toBe('Centro')
  })

  it('is empty where the country’s address has no such line, so a stale one is cleared', async () => {
    const place = await getPlaceAddress([
      part('neighborhood', 'Downtown'),
      part('locality', 'Springfield'),
      part('country', 'United States', 'US'),
    ])
    expect(place.dependentLocality).toBe('')
  })
})

describe('the row a place chosen in the panel’s search writes', () => {
  it('takes Google’s place and clears the other maps’ ids, which named the place before', async () => {
    const values = await buildPlaceRowValues({
      addressComponents: [
        part('locality', 'Springfield'),
        part('administrative_area_level_1', 'Illinois', 'IL'),
        part('country', 'United States', 'US'),
      ],
      id: 'ChIJexample',
      location: { lat: () => 39.7817213, lng: () => -89.6501481 },
    })
    expect(values).toMatchObject({
      appleMapsAuid: null,
      locality: 'Springfield',
      country: 'US',
      googleMapsPlaceId: 'ChIJexample',
      latitude: 39.781721,
      longitude: -89.650148,
      openStreetMapId: null,
      region: 'IL',
    })
  })

  it('clears Google’s place id and the coordinates when the place has none', async () => {
    expect(
      await buildPlaceRowValues({
        addressComponents: [part('country', 'United States', 'US')],
      }),
    ).toMatchObject({
      googleMapsPlaceId: null,
      latitude: null,
      longitude: null,
    })
  })
})

describe('a state typed in the panel', () => {
  it('is taken by its name, as the save turns it into the code', async () => {
    // The panel validates the form's own values, before any save hook.
    const typed = (value: string, country: string) =>
      (state.validate as TextFieldSingleValidation)(value, {
        req,
        siblingData: { country, region: value },
      } as never)
    expect(await typed('Illinois', 'US')).toBe(true)
    expect(await typed('il', 'US')).toBe(true)
    expect(await typed('東京都', 'JP')).toBe(true)
    expect(await typed('Atlantis', 'US')).toBe(
      en['payload-fields'].addressStateUnknown,
    )
  })
})
