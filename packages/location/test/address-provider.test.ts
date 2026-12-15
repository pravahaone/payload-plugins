import { describe, expect, it } from 'vitest'

import type { Config, Field, UIField } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import { createLocationsCollection } from '../src/collections/create-locations-collection'
import { resolveLocationOptions, type LocationOptions } from '../src/options'

const access: LocationOptions['access'] = {
  manageActivities: () => true,
  manageLegalEntities: () => true,
  manageLocations: () => true,
  updateTimezones: () => true,
}

const CLIENT = '@pravahaone/payload-fields/address/client'

/** A site's own search: a postal-code lookup, by import-map path. */
const ownSearch = {
  clientProps: { region: 'JP' },
  path: './address-lookup#PostalCodeLookup',
}

/** The fields of a location's address group, for these address options. */
const addressGroup = (address: LocationOptions['address']): Field[] => {
  const group = createLocationsCollection(
    resolveLocationOptions({ access, address }),
    {} as Config,
  ).fields.find((field) => fieldAffectsData(field) && field.name === 'address')
  return group && fieldHasSubFields(group) ? group.fields : []
}

const component = (fields: Field[], name: string) =>
  fields
    .filter((field): field is UIField => field.type === 'ui')
    .find((field) => field.name === name)?.admin?.components?.Field

describe("a location's address search and check", () => {
  it("are Google's with the site's key when the site gives none of its own", () => {
    const fields = addressGroup({ google: { apiKey: 'key' } })
    expect(component(fields, 'addressSearch')).toEqual({
      clientProps: { apiKey: 'key' },
      path: `${CLIENT}#AddressSearchField`,
    })
    expect(component(fields, 'addressValidationCheck')).toEqual({
      clientProps: { apiKey: 'key', uspsCass: false },
      path: `${CLIENT}#AddressValidationField`,
    })
  })

  it("are the site's own where it gives them, each on its own", () => {
    const fields = addressGroup({
      google: { apiKey: 'key' },
      search: ownSearch,
    })
    expect(component(fields, 'addressSearch')).toEqual(ownSearch)
    expect(component(fields, 'addressValidationCheck')).toEqual({
      clientProps: { apiKey: 'key', uspsCass: false },
      path: `${CLIENT}#AddressValidationField`,
    })
    const checked = addressGroup({ check: './address-lookup#OwnCheck' })
    expect(component(checked, 'addressValidationCheck')).toBe(
      './address-lookup#OwnCheck',
    )
  })

  it('keep the same verdict columns whichever answers', () => {
    const names = (fields: Field[]) =>
      fields
        .filter((field) => fieldAffectsData(field))
        .map((field) => fieldAffectsData(field) && field.name)
        .filter((name) => String(name).startsWith('addressValidation'))
    expect(names(addressGroup({ search: ownSearch }))).toEqual([
      'addressValidationStatus',
      'addressValidationCheckedAt',
    ])
    expect(names(addressGroup({}))).toEqual(
      names(addressGroup({ search: ownSearch })),
    )
  })
})
