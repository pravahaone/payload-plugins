import { describe, expect, it } from 'vitest'

import type {
  CollectionConfig,
  Config,
  Field,
  FieldHook,
  TextField,
} from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import { locationPlugin, type LocationOptions } from '../src'

const access: LocationOptions['access'] = {
  manageActivities: () => true,
  manageLegalEntities: () => true,
  manageLocations: () => true,
  updateTimezones: () => true,
}

/** The app's collections after the plugin ran on a config in `country`. */
const buildCollections = async (
  country: string | undefined,
  address?: LocationOptions['address'],
): Promise<CollectionConfig[]> => {
  const config = await locationPlugin({ access, address })({
    admin: country ? { custom: { country } } : {},
    collections: [
      { slug: 'users', auth: true, fields: [] },
      { slug: 'media', fields: [], upload: true },
    ],
  } as unknown as Config)
  return config.collections ?? []
}

/** The field at `path`, through groups, arrays and rows. */
const requireField = (fields: readonly Field[], path: string[]): Field => {
  const [name, ...rest] = path
  for (const field of fields) {
    if (fieldAffectsData(field) && field.name === name) {
      return rest.length === 0 || !fieldHasSubFields(field)
        ? field
        : requireField(field.fields, rest)
    }
    if (!fieldAffectsData(field) && fieldHasSubFields(field)) {
      try {
        return requireField(field.fields, path)
      } catch {
        // Not in this row; the next field may hold it.
      }
    }
  }
  throw new Error(`no field ${path.join('.')}`)
}

const getCollectionFields = (collections: CollectionConfig[], slug: string) =>
  collections.find((collection) => collection.slug === slug)!.fields

/** The country a new address at `path` starts in. */
const getNewAddressCountry = (fields: readonly Field[], path: string[]) =>
  (
    requireField(fields, [...path, 'country']) as {
      defaultValue: () => unknown
    }
  ).defaultValue()

/** A national number as the phone field stores it. */
const getStoredNumber = (fields: readonly Field[], value: string) => {
  const hook = (requireField(fields, ['phones', 'number']) as TextField).hooks!
    .beforeChange![0] as FieldHook
  return hook({ value } as Parameters<FieldHook>[0])
}

describe("the site's country", () => {
  it('is the one a new address and a phone number are read in when the plugin is given none', async () => {
    const collections = await buildCollections('GB')
    const locations = getCollectionFields(collections, 'locations')
    expect.soft(getNewAddressCountry(locations, ['address'])).toBe('GB')
    expect
      .soft(
        getNewAddressCountry(
          getCollectionFields(collections, 'legal-entities'),
          ['mailingAddress'],
        ),
      )
      .toBe('GB')
    expect
      .soft(getStoredNumber(locations, '020 7946 0000'))
      .toBe('+442079460000')
  })

  it("gives way to the plugin's own option, and is US where neither is set", async () => {
    const given = getCollectionFields(
      await buildCollections('GB', { defaultCountry: 'CA' }),
      'locations',
    )
    expect(getNewAddressCountry(given, ['address'])).toBe('CA')
    const neither = getCollectionFields(
      await buildCollections(undefined),
      'locations',
    )
    expect(getNewAddressCountry(neither, ['address'])).toBe('US')
    expect(getStoredNumber(neither, '(312) 555-0134')).toBe('+13125550134')
  })
})
