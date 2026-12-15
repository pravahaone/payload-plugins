import { describe, expect, it } from 'vitest'

import type { UIField } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import * as address from '../src/address'
import * as client from '../src/client/address'

const CLIENT = '@pravahaone/payload-fields/address/client'

/** A site's own search: a postal-code lookup of its own, by import-map path. */
const ownSearch = {
  clientProps: { region: 'JP' },
  path: './address-lookup#PostalCodeLookup',
}

/** A site's own check, as a bare import-map path. */
const ownCheck = './address-lookup#OwnAddressCheck'

const getAdminComponent = (field: UIField | undefined) =>
  field?.admin?.components?.Field

describe("Google's address lookup", () => {
  it('places the same search, columns and check as it always has', () => {
    const lookup = address.googleAddressValidation({
      apiKey: 'key',
      uspsCass: true,
    })
    expect(lookup.search).toEqual({
      name: 'addressSearch',
      type: 'ui',
      admin: {
        components: {
          Field: {
            clientProps: { apiKey: 'key' },
            path: `${CLIENT}#AddressSearchField`,
          },
        },
      },
    })
    expect(lookup.check).toEqual({
      name: 'addressValidationCheck',
      type: 'ui',
      admin: {
        components: {
          Field: {
            clientProps: { apiKey: 'key', uspsCass: true },
            path: `${CLIENT}#AddressValidationField`,
          },
        },
      },
    })
    expect(
      lookup.columns.map((column) => ({
        ...column,
        access: Object.keys((column as { access: object }).access),
        hooks: (column as { hooks: { beforeChange: unknown[] } }).hooks
          .beforeChange.length,
      })),
    ).toEqual([
      {
        name: 'addressValidationStatus',
        type: 'text',
        access: ['create', 'update'],
        hooks: 1,
        admin: { hidden: true },
      },
      {
        name: 'addressValidationCheckedAt',
        type: 'date',
        access: ['create', 'update'],
        hooks: 1,
        admin: { hidden: true },
      },
    ])
  })

  it('turns USPS off unless asked, with no key at all', () => {
    const lookup = address.googleAddressValidation({})
    expect(getAdminComponent(lookup.search)).toEqual({
      clientProps: { apiKey: undefined },
      path: `${CLIENT}#AddressSearchField`,
    })
    expect(getAdminComponent(lookup.check)).toEqual({
      clientProps: { apiKey: undefined, uspsCass: false },
      path: `${CLIENT}#AddressValidationField`,
    })
  })
})

describe("a site's own address search and check", () => {
  it('are placed where Google’s go, beside the same verdict columns', () => {
    expect(Object.keys(address)).toContain('addressValidation')
    const lookup = address.addressValidation({
      check: ownCheck,
      search: ownSearch,
    })
    expect(lookup.search.name).toBe('addressSearch')
    expect(getAdminComponent(lookup.search)).toEqual(ownSearch)
    expect(lookup.check.name).toBe('addressValidationCheck')
    expect(getAdminComponent(lookup.check)).toBe(ownCheck)
    expect(
      lookup.columns.map((column) => fieldAffectsData(column) && column.name),
    ).toEqual(['addressValidationStatus', 'addressValidationCheckedAt'])
  })

  it("keep the access rule and the stale-verdict hook of Google's columns", () => {
    const own = address.addressValidation({}).columns
    const google = address.googleAddressValidation({}).columns
    own.forEach((column, at) => {
      const theirs = google[at] as typeof column & {
        access: object
        hooks: object
      }
      expect(column).toEqual(theirs)
    })
  })

  it('place nothing in a slot left empty', () => {
    const lookup = address.addressValidation({})
    expect(getAdminComponent(lookup.search)).toBeUndefined()
    expect(getAdminComponent(lookup.check)).toBeUndefined()
  })

  it("can stand in one slot while Google's keeps the other", () => {
    expect(Object.keys(address)).toContain('googleAddressComponents')
    const google = address.googleAddressComponents({ apiKey: 'key' })
    const lookup = address.addressValidation({
      check: google.check,
      search: ownSearch,
    })
    expect(getAdminComponent(lookup.search)).toEqual(ownSearch)
    expect(lookup.check).toEqual(
      address.googleAddressValidation({ apiKey: 'key' }).check,
    )
  })
})

describe('recording a verdict from any check', () => {
  it('writes the status and the time beside the address', () => {
    expect(Object.keys(client)).toContain('setAddressVerdict')
    const writes: { path: string; type: string; value: unknown }[] = []
    const checkedAt = client.setAddressVerdict({
      dispatchFields: (action) => writes.push(action),
      path: 'addresses.2.addressValidationCheck',
      status: 'needs-review',
    })
    expect(writes).toEqual([
      {
        path: 'addresses.2.addressValidationStatus',
        type: 'UPDATE',
        value: 'needs-review',
      },
      {
        path: 'addresses.2.addressValidationCheckedAt',
        type: 'UPDATE',
        value: checkedAt,
      },
    ])
    expect(new Date(checkedAt).toISOString()).toBe(checkedAt)
  })
})
