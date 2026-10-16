import type {
  Field,
  FieldAccess,
  RowField,
  TextFieldSingleValidation,
  UIField,
} from 'payload'

import { isPostalCodeValid } from './address-rules'
import { countryLabel, countryOptions } from './countries'
import { everyLanguage, tr } from './translations/labels'

export {
  addressLines,
  appleMapsUrl,
  formatAddressLine,
  googleMapsUrl,
  type PostalAddressRow,
} from './address-maps'
export {
  addressRules,
  isPostalCodeValid,
  type AddressPart,
} from './address-rules'
export {
  COUNTRY_CODES,
  countryLabel,
  countryOptions,
  type CountryCode,
} from './countries'

/** What the postal code field refuses a postal code with; a page maps it back to its own words. */
export const INVALID_POSTAL_CODE = 'Invalid postal code'

/**
 * A postal address as flat sibling fields named as schema.org/PostalAddress
 * names its parts (`streetAddress`, `extendedAddress`, `city`, `state`,
 * `postalCode`, `country`), one shape for every country: the server holds
 * only the postal code's pattern for the row's country, or `defaultCountry()`'s
 * where it names none, and the country defaults to it per document. Spread
 * into an array's row or a named group.
 */
export const addressFields = ({
  defaultCountry,
}: {
  defaultCountry: () => string
}): Field[] => [
  {
    name: 'streetAddress',
    type: 'text',
    label: tr('payload-fields:addressStreet'),
    admin: {
      placeholder: everyLanguage(
        (file) => file['payload-fields'].addressStreetPlaceholder,
      ),
    },
  },
  {
    // schema.org's second line, which the vCard and JSON-LD mappings read;
    // Google's search and validation leave it alone.
    name: 'extendedAddress',
    type: 'text',
    label: tr('payload-fields:addressExtended'),
    admin: {
      placeholder: everyLanguage(
        (file) => file['payload-fields'].addressExtendedPlaceholder,
      ),
    },
  },
  {
    name: 'city',
    type: 'text',
    label: tr('payload-fields:addressCity'),
    admin: { width: '15%' },
  },
  {
    name: 'state',
    type: 'text',
    label: tr('payload-fields:addressState'),
    admin: { width: '10%' },
  },
  {
    name: 'postalCode',
    type: 'text',
    label: tr('payload-fields:addressPostalCode'),
    // `siblingData` holds the row's own country.
    validate: ((value, { siblingData }) =>
      !value ||
      isPostalCodeValid(
        (siblingData as { country?: string })?.country || defaultCountry(),
        value,
      ) ||
      INVALID_POSTAL_CODE) satisfies TextFieldSingleValidation,
    admin: { placeholder: '12345', width: '15%' },
  },
  {
    name: 'country',
    type: 'select',
    label: tr('payload-fields:addressCountry'),
    // A function, so Payload reads the default per document.
    defaultValue: () => defaultCountry(),
    // In English order, which the stored enum keeps; named in the panel's language.
    options: countryOptions('en').map(({ value }) => ({
      label: ({ i18n }) => countryLabel(value, i18n.language),
      value,
    })),
    admin: { width: '15%' },
  },
]

/** The place ids a map link reads: Apple's AUID alone, or Google's place id with the coordinates. */
export const placeIdFields = (): Field[] => [
  {
    name: 'appleMapsAuid',
    type: 'text',
    label: tr('payload-fields:addressAppleMapsAuid'),
  },
  {
    name: 'googleMapsPlaceId',
    type: 'text',
    label: tr('payload-fields:addressGoogleMapsPlaceId'),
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
      label: tr('payload-fields:addressLatitude'),
      admin: { step: 0.000001, width: '50%' },
      max: 90,
      min: -90,
    },
    {
      name: 'longitude',
      type: 'number',
      label: tr('payload-fields:addressLongitude'),
      admin: { step: 0.000001, width: '50%' },
      max: 180,
      min: -180,
    },
  ],
})

const CLIENT = '@pravahaone/payload-fields/address/client'

/**
 * The verdict is staff's, from the action in the panel: never written by
 * the account whose own record holds the address.
 */
const notOwnRecord: FieldAccess = ({ id, req }) =>
  Boolean(req.user) && String(req.user!.id) !== String(id)

/**
 * Google's lookup and Address Validation for an address, with the site's browser key handed to the admin components as
 * `clientProps`; without a key both render nothing. `search` goes above the
 * address's fields, `columns` beside them (the verdict and when it was
 * reached, hidden, stamped only by the action), `check` below them. Nothing
 * here gates a save.
 */
export const googleAddressValidation = ({
  apiKey,
  uspsCass = false,
}: {
  apiKey?: string
  /** Also put a US or Puerto Rico address to USPS's CASS check. */
  uspsCass?: boolean
}): { check: UIField; columns: Field[]; search: UIField } => ({
  check: {
    name: 'addressValidationCheck',
    type: 'ui',
    admin: {
      components: {
        Field: {
          clientProps: { apiKey, uspsCass },
          path: `${CLIENT}#AddressValidationField`,
        },
      },
    },
  },
  columns: [
    {
      name: 'addressValidationStatus',
      type: 'text',
      access: { create: notOwnRecord, update: notOwnRecord },
      admin: { hidden: true },
    },
    {
      name: 'addressValidationCheckedAt',
      type: 'date',
      access: { create: notOwnRecord, update: notOwnRecord },
      admin: { hidden: true },
    },
  ],
  search: {
    name: 'addressSearch',
    type: 'ui',
    admin: {
      components: {
        Field: {
          clientProps: { apiKey },
          path: `${CLIENT}#AddressSearchField`,
        },
      },
    },
  },
})
