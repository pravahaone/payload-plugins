import { describe, expect, it, vi } from 'vitest'

import type { SelectField, TextField, TextFieldSingleValidation } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import {
  addressFields,
  coordinatesField,
  INVALID_POSTAL_CODE,
  placeIdFields,
} from '../src/address'
import { enTranslations as en } from '../src/translations/languages/en'

const fields = addressFields({ defaultCountry: () => 'US' })
/** What a validator reads off the request: the config, and English, as a page asks. */
const req = {
  payload: { config: {} },
  t: (key: string) =>
    en['payload-fields'][
      key.split(':')[1] as keyof (typeof en)['payload-fields']
    ] ?? key,
}
const named = (name: string) =>
  fields.find((field) => fieldAffectsData(field) && field.name === name)

describe('the address fields', () => {
  it('are the seven parts, flat, with the place ids and coordinates beside them', () => {
    expect(
      fields.map((field) => fieldAffectsData(field) && field.name),
    ).toEqual([
      'streetAddress',
      'extendedAddress',
      'dependentLocality',
      'locality',
      'region',
      'postalCode',
      'country',
    ])
    expect(
      placeIdFields().map((field) => fieldAffectsData(field) && field.name),
    ).toEqual(['appleMapsAuid', 'googleMapsPlaceId', 'openStreetMapId'])
    expect(
      coordinatesField().fields.map(
        (field) => fieldAffectsData(field) && field.name,
      ),
    ).toEqual(['latitude', 'longitude'])
  })

  it('clean and limit the dependent locality as the city, and show it only where the country has one', async () => {
    const field = named('dependentLocality') as TextField
    const city = named('locality') as TextField
    expect(field.maxLength).toBe(city.maxLength)
    expect(field.hooks?.beforeValidate).toEqual(city.hooks?.beforeValidate)
    const shown = (country?: string) =>
      field.admin!.condition!({}, { country }, {} as never)
    expect(shown('BR')).toBe(true)
    expect(shown('US')).toBe(false)
    // The default country decides where the row names none.
    expect(shown()).toBe(false)
    expect(
      addressFields({ defaultCountry: () => 'MX' })
        .filter(fieldAffectsData)
        .find((one) => one.name === 'dependentLocality')!.admin!.condition!(
        {},
        {},
        {} as never,
      ),
    ).toBe(true)
  })

  it('take an OpenStreetMap element only as node/123, way/123 or relation/123', async () => {
    const field = placeIdFields().find(
      (one) => fieldAffectsData(one) && one.name === 'openStreetMapId',
    ) as TextField
    const check = (value: string) =>
      (field.validate as TextFieldSingleValidation)(value, { req } as never)
    expect(await check('node/1')).toBe(true)
    expect(await check('way/123')).toBe(true)
    expect(await check('relation/45678')).toBe(true)
    expect(await check('')).toBe(true)
    for (const wrong of [
      '123',
      'way/',
      'way/12a',
      'Way/1',
      'area/1',
      'way/0',
    ]) {
      expect(await check(wrong)).toBe(
        en['payload-fields'].addressOpenStreetMapIdInvalid,
      )
    }
  })

  it('add a recipient and an organization only when asked', () => {
    const names = (recipient?: boolean) =>
      addressFields({ defaultCountry: () => 'US', recipient })
        .filter(fieldAffectsData)
        .map((field) => field.name)
    expect(names()).not.toContain('recipient')
    expect(names(false)).not.toContain('organization')
    expect(names(true).slice(0, 3)).toEqual([
      'recipient',
      'organization',
      'streetAddress',
    ])
    const sent = addressFields({ defaultCountry: () => 'US', recipient: true })
    for (const name of ['recipient', 'organization']) {
      const field = sent.find(
        (one) => fieldAffectsData(one) && one.name === name,
      ) as TextField
      expect(field.maxLength).toBe(200)
      expect(field.hooks?.beforeValidate).toHaveLength(1)
    }
  })

  it('want no other part for a recipient alone, which names no place', () => {
    const fields = addressFields({
      defaultCountry: () => 'US',
      recipient: true,
    })
    const city = fields.find(
      (one) => fieldAffectsData(one) && one.name === 'locality',
    ) as TextField
    expect(
      (city.validate as TextFieldSingleValidation)('', {
        req,
        siblingData: { country: 'US', recipient: 'Ada Lovelace' },
      } as never),
    ).toBe(true)
  })

  it('give the postal code no placeholder, since each country writes its own', () => {
    expect(
      (named('postalCode') as TextField).admin?.placeholder,
    ).toBeUndefined()
  })

  it('hold a postal code to the row’s country, or the default’s', () => {
    const validate = (named('postalCode') as TextField)
      .validate as TextFieldSingleValidation
    const check = (value: string, country?: string) =>
      validate(value, { req, siblingData: { country } } as never)
    expect(check('62701')).toBe(true)
    expect(check('ZE9 9ZZ')).toBe(INVALID_POSTAL_CODE)
    expect(check('ZE9 9ZZ', 'GB')).toBe(true)
  })

  it('want every part the country requires once any part is filled, the country aside', () => {
    const check = (name: string, row: Record<string, string>) =>
      ((named(name) as TextField).validate as TextFieldSingleValidation)(
        row[name] ?? '',
        { req, siblingData: row } as never,
      )
    expect(check('locality', { country: 'US' })).toBe(true)
    expect(
      check('locality', { country: 'US', streetAddress: '1 Main St' }),
    ).toBe('validation:required')
    expect(check('region', { country: 'US', region: 'Atlantis' })).toBe(
      en['payload-fields'].addressStateUnknown,
    )
    expect(check('region', { country: 'US', region: 'IL' })).toBe(true)
  })

  it('store a state as its code, and a postal code in capitals', async () => {
    const hook = (name: string) =>
      (named(name) as TextField).hooks!.beforeChange!.at(-1)!
    expect(
      await hook('region')({
        siblingData: { country: 'US' },
        value: 'Illinois',
      } as never),
    ).toBe('IL')
    expect(
      await hook('region')({
        siblingData: { country: 'GB' },
        value: 'Kent',
      } as never),
    ).toBe('Kent')
    expect(
      await hook('postalCode')({ siblingData: {}, value: 'ze9 9zz' } as never),
    ).toBe('ZE9 9ZZ')
  })

  it('keep the countries in English order and name them in the panel’s language', () => {
    const { options } = named('country') as SelectField
    const first = options[0] as {
      label: (args: { i18n: { language: string } }) => string
      value: string
    }
    expect(first.value).toBe('AF')
    expect(first.label({ i18n: { language: 'en' } })).toBe('Afghanistan')
    expect(first.label({ i18n: { language: 'es' } })).toBe('Afganistán')
  })

  it('keep the stored order of the countries whatever names the runtime gives them', () => {
    // A runtime that renames Afghanistan, as a CLDR update renames a country.
    vi.stubGlobal('Intl', {
      ...Intl,
      DisplayNames: class {
        of(code: string) {
          return code === 'AF' ? 'Zed' : code
        }
      },
    })
    try {
      const { options } = addressFields({ defaultCountry: () => 'US' }).find(
        (field) => fieldAffectsData(field) && field.name === 'country',
      ) as SelectField
      const values = options.map(
        (option) => (option as { value: string }).value,
      )
      expect(values.slice(0, 3)).toEqual(['AF', 'AX', 'AL'])
      expect(values).toHaveLength(250)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
