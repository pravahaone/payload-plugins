import { describe, expect, it } from 'vitest'

import type { SelectField, TextField, TextFieldSingleValidation } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import {
  addressFields,
  coordinatesField,
  INVALID_POSTAL_CODE,
  placeIdFields,
} from '../src/address'

const fields = addressFields({ defaultCountry: () => 'US' })
const named = (name: string) =>
  fields.find((field) => fieldAffectsData(field) && field.name === name)

describe('the address fields', () => {
  it('are schema.org’s parts, flat, with the place ids and coordinates beside them', () => {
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

  it('hold a postal code to the row’s country, or the default’s', () => {
    const validate = (named('postalCode') as TextField)
      .validate as TextFieldSingleValidation
    const check = (value: string, country?: string) =>
      validate(value, { siblingData: { country } } as never)
    expect(check('62701')).toBe(true)
    expect(check('SW1A 2AA')).toBe(INVALID_POSTAL_CODE)
    expect(check('SW1A 2AA', 'GB')).toBe(true)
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
})
