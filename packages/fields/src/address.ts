import type {
  Field,
  FieldAccess,
  FieldHook,
  RowField,
  TextFieldSingleValidation,
  UIField,
} from 'payload'
import { text } from 'payload/shared'

import { OPEN_STREET_MAP_ID } from './address-maps'
import { cleanText } from './clean-text'
import { COUNTRY_CODES, getCountryLabel } from './countries'
import {
  getAddressRules,
  isPostalCodeValid,
  getSubdivisionKey,
  type AddressPart,
} from './get-address-rules'
import type { GoogleAddressOptions } from './react/address/validate-address'
import { buildStaticLabel, translateLabel } from './translations/labels'

export {
  formatPostalAddressLines,
  getPostalRegion,
  buildAppleMapsUrl,
  formatAddressLine,
  buildGoogleMapsUrl,
  buildOpenStreetMapUrl,
  type PostalAddressRow,
} from './address-maps'
export {
  getAddressRules,
  isPostalCodeValid,
  getSubdivisionKey,
  type AddressPart,
} from './get-address-rules'
export type { GoogleAddressOptions } from './react/address/validate-address'
export {
  COUNTRY_CODES,
  getCountryLabel,
  getCountryOptions,
  type CountryCode,
} from './countries'

/**
 * What the postal code field refuses a postal code with, in English: a page
 * asks in English and maps it to its own words; the admin panel shows its
 * own language.
 */
export const INVALID_POSTAL_CODE = 'Invalid postal code'

/** A row of `addressFields()` as a hook or validator sees it. */
type AddressRow = Partial<
  Record<AddressPart | 'country' | 'extendedAddress', null | string>
>

/**
 * The parts a person fills in; the country always has a default, so it is not
 * one.
 */
const FILLED_PARTS = [
  'streetAddress',
  'extendedAddress',
  'dependentLocality',
  'locality',
  'region',
  'postalCode',
] as const

/**
 * Returns the fields of who an address is for: a person and an organization.
 */
const recipientFields = (): Field[] => [
  {
    name: 'recipient',
    type: 'text',
    maxLength: 200,
    hooks: { beforeValidate: [cleanText] },
    label: translateLabel('payload-fields:addressRecipient'),
  },
  {
    name: 'organization',
    type: 'text',
    maxLength: 200,
    hooks: { beforeValidate: [cleanText] },
    label: translateLabel('payload-fields:addressOrganization'),
  },
]

/**
 * Returns a validator that runs Payload's own check of a part, then its
 * country's rules, refusing: a part the
 * country requires, left empty in a row with any part filled; a region
 * that is not one of those the country lists; a postal code not written
 * the way the country writes them.
 */
const partCheck =
  (
    part: AddressPart,
    defaultCountry: () => string,
  ): TextFieldSingleValidation =>
  (value, options) => {
    const own = text(value, options)
    if (own !== true) return own
    const row = (options.siblingData ?? {}) as AddressRow
    const country = row.country || defaultCountry()
    const rules = getAddressRules(country)
    const given = value?.trim() ?? ''
    if (!given) {
      const filled = FILLED_PARTS.some((name) => row[name]?.trim())
      return filled && rules.required.includes(part)
        ? options.req.t('validation:required')
        : true
    }
    // A name is taken as its code: a save turns it into the code before
    // this runs, and the admin panel checks what was typed.
    if (
      part === 'region' &&
      rules.subdivisions.length > 0 &&
      !getSubdivisionKey(country, given)
    ) {
      return options.req.t('payload-fields:addressStateUnknown' as never)
    }
    if (part === 'postalCode' && !isPostalCodeValid(country, given)) {
      return options.req.t('payload-fields:invalidPostalCode' as never)
    }
    return true
  }

/**
 * Returns a postal address as flat sibling fields, one shape for every country.
 * The parts are named after schema.org/PostalAddress's without its `address`
 * prefix (`streetAddress`, `locality`, `region`, `postalCode`, `country`), with
 * `extendedAddress`, the second line, and `dependentLocality`, Google's name
 * for a neighborhood or district below the locality, beside them; the admin
 * panel shows `dependentLocality` only for a country whose address has one.
 *
 * Every write is held to the country's rules, the row's own or
 * `defaultCountry()`'s where it names none: a row with any part filled has
 * every part the country requires, a region is stored as the code of one the
 * country lists (a name is turned into its code), and a postal code is written
 * the country's way, in capitals. An empty row saves. The country defaults to
 * `defaultCountry()` per document. Spread into an array's row or a named group.
 *
 * With `recipient: true`, the row also has `recipient` and `organization`, who
 * the address is for, first; neither counts as a filled part, since neither
 * names a place.
 *
 * @example
 * addressFields({ defaultCountry: () => 'US', recipient: true })
 */
export const addressFields = ({
  defaultCountry,
  recipient = false,
}: {
  defaultCountry: () => string
  /**
   * Whether the row has a recipient and an organization, for an address a
   * parcel is sent to.
   * @default false
   */
  recipient?: boolean
}): Field[] => [
  ...(recipient ? recipientFields() : []),
  {
    name: 'streetAddress',
    type: 'text',
    maxLength: 200,
    hooks: { beforeValidate: [cleanText] },
    validate: partCheck('streetAddress', defaultCountry),
    label: translateLabel('payload-fields:addressStreet'),
    admin: {
      placeholder: buildStaticLabel(
        (file) => file['payload-fields'].addressStreetPlaceholder,
      ),
    },
  },
  {
    // schema.org's second line, which the vCard and JSON-LD mappings read;
    // Google's search and validation leave it alone.
    name: 'extendedAddress',
    type: 'text',
    maxLength: 200,
    hooks: { beforeValidate: [cleanText] },
    label: translateLabel('payload-fields:addressExtended'),
    admin: {
      placeholder: buildStaticLabel(
        (file) => file['payload-fields'].addressExtendedPlaceholder,
      ),
    },
  },
  {
    // Google's dependent locality (`%D`), named as Google's metadata and
    // libaddressinput name it; schema.org has no name for it.
    name: 'dependentLocality',
    type: 'text',
    maxLength: 100,
    hooks: { beforeValidate: [cleanText] },
    validate: partCheck('dependentLocality', defaultCountry),
    label: translateLabel('payload-fields:addressDependentLocality'),
    admin: {
      // Shown only for a country whose address has the line.
      condition: (_, siblingData: AddressRow) =>
        getAddressRules(
          siblingData?.country || defaultCountry(),
        ).parts.includes('dependentLocality'),
      width: '15%',
    },
  },
  {
    name: 'locality',
    type: 'text',
    maxLength: 100,
    hooks: { beforeValidate: [cleanText] },
    validate: partCheck('locality', defaultCountry),
    label: translateLabel('payload-fields:addressCity'),
    admin: { width: '15%' },
  },
  {
    name: 'region',
    type: 'text',
    maxLength: 100,
    hooks: {
      beforeValidate: [cleanText],
      beforeChange: [
        ({ siblingData, value }) =>
          typeof value === 'string' && value
            ? (getSubdivisionKey(
                (siblingData as AddressRow).country || defaultCountry(),
                value,
              ) ?? value)
            : value,
      ],
    },
    validate: partCheck('region', defaultCountry),
    label: translateLabel('payload-fields:addressState'),
    admin: { width: '10%' },
  },
  {
    name: 'postalCode',
    type: 'text',
    maxLength: 20,
    hooks: {
      beforeValidate: [cleanText],
      beforeChange: [
        ({ value }) =>
          typeof value === 'string' ? value.toUpperCase() : value,
      ],
    },
    validate: partCheck('postalCode', defaultCountry),
    label: translateLabel('payload-fields:addressPostalCode'),
    admin: { width: '15%' },
  },
  {
    name: 'country',
    type: 'select',
    label: translateLabel('payload-fields:addressCountry'),
    // A function, so Payload reads the default per document.
    defaultValue: () => defaultCountry(),
    // The stored enum's order, fixed; named in the admin panel's language.
    options: COUNTRY_CODES.map((value) => ({
      label: ({ i18n }) => getCountryLabel(value, i18n.language),
      value,
    })),
    admin: { width: '15%' },
  },
]

/**
 * Returns the fields of the place ids a map link reads: Apple's AUID,
 * Google's place id and OpenStreetMap's element id (`node/123`, `way/123`
 * or `relation/123`). OpenStreetMap has no permanent place id: the element
 * is the map's own record, which a mapper's edit can delete or replace, so
 * the id may need updating; without one, the link uses the coordinates.
 */
export const placeIdFields = (): Field[] => [
  {
    name: 'appleMapsAuid',
    type: 'text',
    label: translateLabel('payload-fields:addressAppleMapsAuid'),
  },
  {
    name: 'googleMapsPlaceId',
    type: 'text',
    label: translateLabel('payload-fields:addressGoogleMapsPlaceId'),
  },
  {
    name: 'openStreetMapId',
    type: 'text',
    hooks: { beforeValidate: [cleanText] },
    validate: ((value, options) => {
      const own = text(value, options)
      if (own !== true || !value) return own
      return (
        OPEN_STREET_MAP_ID.test(value) ||
        options.req.t('payload-fields:addressOpenStreetMapIdInvalid' as never)
      )
    }) satisfies TextFieldSingleValidation,
    label: translateLabel('payload-fields:addressOpenStreetMapId'),
    admin: {
      description: translateLabel(
        'payload-fields:addressOpenStreetMapIdDescription',
      ),
    },
  },
]

/**
 * Returns `latitude` and `longitude` in a row, for a map and structured data.
 */
export const coordinatesField = (): RowField => ({
  type: 'row',
  fields: [
    {
      name: 'latitude',
      type: 'number',
      label: ({ t }) => t('fields:latitude'),
      admin: { step: 0.000001, width: '50%' },
      max: 90,
      min: -90,
    },
    {
      name: 'longitude',
      type: 'number',
      label: ({ t }) => t('fields:longitude'),
      admin: { step: 0.000001, width: '50%' },
      max: 180,
      min: -180,
    },
  ],
})

const CLIENT = '@pravahaone/payload-fields/address/client'

/**
 * Lets a signed-in user write the verdict, except on their own record: the
 * verdict is staff's, from the action in the admin panel. A record of
 * another collection is never the user's own, whatever its id.
 */
const canWriteAddressVerdict: FieldAccess = ({ collection, id, req }) =>
  Boolean(req.user) &&
  !(
    collection?.slug === req.user!.collection &&
    String(req.user!.id) === String(id)
  )

/** The parts of an address a verdict was reached for. */
const VERDICT_PARTS = [...FILLED_PARTS, 'country'] as const

/**
 * Drops a verdict the save carries unchanged once the address it was
 * reached for has changed: a member may change the address but not the
 * verdict, so Payload would keep the stored one beside a new address.
 */
const dropStaleVerdict: FieldHook = ({
  previousSiblingDoc,
  siblingData,
  value,
}) => {
  const before = (previousSiblingDoc ?? {}) as Record<string, unknown>
  const after = siblingData as Record<string, unknown>
  const checkedAt = (row: Record<string, unknown>) =>
    row.addressValidationCheckedAt
      ? new Date(row.addressValidationCheckedAt as string).getTime()
      : null
  const moved = VERDICT_PARTS.some(
    (part) => (after[part] ?? '') !== (before[part] ?? ''),
  )
  return moved && checkedAt(after) === checkedAt(before) ? null : value
}

/**
 * Returns the columns of the verdict a check records, with the hook and
 * access that keep them.
 */
const verdictColumns = (): Field[] => [
  {
    name: 'addressValidationStatus',
    type: 'text',
    access: { create: canWriteAddressVerdict, update: canWriteAddressVerdict },
    hooks: { beforeChange: [dropStaleVerdict] },
    admin: { hidden: true },
  },
  {
    name: 'addressValidationCheckedAt',
    type: 'date',
    access: { create: canWriteAddressVerdict, update: canWriteAddressVerdict },
    hooks: { beforeChange: [dropStaleVerdict] },
    admin: { hidden: true },
  },
]

/** Returns a UI field in the address's row, with its component where given. */
const slot = (name: string, component: AddressComponent | undefined): UIField =>
  component
    ? { name, type: 'ui', admin: { components: { Field: component } } }
    : { name, type: 'ui', admin: {} }

/**
 * An admin component an address search or check is, by import-map path,
 * as Payload's own `admin.components.Field` takes it: a path, or a path
 * with the `clientProps` it is given.
 */
export type AddressComponent = Exclude<
  NonNullable<NonNullable<UIField['admin']['components']>['Field']>,
  false
>

/**
 * Returns an address search and check from any provider. `columns` hold the
 * verdict and when it was reached: hidden, never written by the account on its
 * own record, and cleared when the address changes after it. `search` goes
 * above the address's fields, `columns` beside them, `check` below them; each
 * UI field holds the component given for it, or nothing. Every check records
 * the same verdict in the same columns, whoever answers it.
 * @example
 * addressValidation({ search: './postal-code-lookup#PostalCodeLookup' })
 */
export const addressValidation = ({
  check,
  search,
}: {
  /**
   * The component below the address that asks a service and records a verdict.
   */
  check?: AddressComponent
  /** The component above the address that fills its fields from a search. */
  search?: AddressComponent
} = {}): { check: UIField; columns: Field[]; search: UIField } => ({
  check: slot('addressValidationCheck', check),
  columns: verdictColumns(),
  search: slot('addressSearch', search),
})

/**
 * Returns Google's place search and Address Validation as the two components
 * `addressValidation()` takes, with the app's browser key as their
 * `clientProps`; without a key both render nothing.
 */
export const googleAddressComponents = ({
  apiKey,
  uspsCass = false,
}: GoogleAddressOptions): {
  check: AddressComponent
  search: AddressComponent
} => ({
  check: {
    clientProps: { apiKey, uspsCass },
    path: `${CLIENT}#AddressValidationField`,
  },
  search: { clientProps: { apiKey }, path: `${CLIENT}#AddressSearchField` },
})

/**
 * Returns Google's search and Address Validation for an address:
 * `addressValidation()` with Google's two components. A failed or missing
 * check never stops a save.
 */
export const googleAddressValidation = (
  options: GoogleAddressOptions,
): { check: UIField; columns: Field[]; search: UIField } =>
  addressValidation(googleAddressComponents(options))
