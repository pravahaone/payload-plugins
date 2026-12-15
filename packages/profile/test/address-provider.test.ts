import { describe, expect, it } from 'vitest'

import type { Field, UIField } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import { addressesField } from '../src/fields/contact-lists'
import { resolveProfileOptions } from '../src/options'

const CLIENT = '@pravahaone/payload-fields/address/client'

/** A site's own search: a lookup on OpenStreetMap data, by import-map path. */
const ownSearch = {
  clientProps: { server: 'https://geocoder.example.org' },
  path: './address-lookup#OpenStreetMapSearch',
}

/** Every field of an address row, the row's own `row` opened. */
const rowFields = (address: Parameters<typeof addressesField>[0]): Field[] =>
  addressesField(address).fields.flatMap((field) =>
    field.type === 'row' && fieldHasSubFields(field) ? field.fields : [field],
  )

const component = (fields: Field[], name: string) =>
  fields
    .filter((field): field is UIField => field.type === 'ui')
    .find((field) => field.name === name)?.admin?.components?.Field

describe("a member's address search and check", () => {
  it('pass from the options to the addresses as the site gave them', () => {
    const resolved = resolveProfileOptions({
      address: { check: './address-lookup#OwnCheck', search: ownSearch },
    }).address
    expect(resolved.search).toEqual(ownSearch)
    expect(resolved.check).toBe('./address-lookup#OwnCheck')
    expect(resolved.google).toEqual({ apiKey: undefined, uspsCass: false })
  })

  it("are the site's own where it gives them, and Google's in the other place", () => {
    const fields = rowFields({
      defaultCountry: 'JP',
      google: { apiKey: 'key' },
      maxRows: 5,
      search: ownSearch,
    })
    expect(component(fields, 'addressSearch')).toEqual(ownSearch)
    expect(component(fields, 'addressValidationCheck')).toEqual({
      clientProps: { apiKey: 'key', uspsCass: false },
      path: `${CLIENT}#AddressValidationField`,
    })
  })

  it('keep the verdict columns in the row whichever answers', () => {
    const names = rowFields({
      check: './address-lookup#OwnCheck',
      defaultCountry: 'JP',
      google: {},
      maxRows: 5,
    })
      .filter((field) => fieldAffectsData(field))
      .map((field) => fieldAffectsData(field) && field.name)
    expect(names).toContain('addressValidationStatus')
    expect(names).toContain('addressValidationCheckedAt')
  })
})
