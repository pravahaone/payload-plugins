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
  it('are the six parts, flat, with the place ids and coordinates beside them', () => {
    expect(
      fields.map((field) => fieldAffectsData(field) && field.name),
    ).toEqual([
      'streetAddress',
      'extendedAddress',
      'city',
      'state',
      'postalCode',
      'country',
    ])
    expect(
      placeIdFields().map((field) => fieldAffectsData(field) && field.name),
    ).toEqual(['appleMapsAuid', 'googleMapsPlaceId'])
    expect(
      coordinatesField().fields.map(
        (field) => fieldAffectsData(field) && field.name,
      ),
    ).toEqual(['latitude', 'longitude'])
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
    expect(check('city', { country: 'US' })).toBe(true)
    expect(check('city', { country: 'US', streetAddress: '1 Main St' })).toBe(
      'validation:required',
    )
    expect(check('state', { country: 'US', state: 'Atlantis' })).toBe(
      en['payload-fields'].addressStateUnknown,
    )
    expect(check('state', { country: 'US', state: 'IL' })).toBe(true)
  })

  it('store a state as its code, and a postal code in capitals', async () => {
    const hook = (name: string) =>
      (named(name) as TextField).hooks!.beforeChange!.at(-1)!
    expect(
      await hook('state')({
        siblingData: { country: 'US' },
        value: 'Illinois',
      } as never),
    ).toBe('IL')
    expect(
      await hook('state')({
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
