import {
  isValidPhoneNumber,
  parsePhoneNumberWithError,
  type CountryCode,
  type PhoneNumber,
} from 'libphonenumber-js'

import type { FieldHook, TextField } from 'payload'
import { text } from 'payload/shared'

import { translateLabel } from './translations/labels'

/**
 * What the number field refuses a number with, in English: a page asks in
 * English and maps it to its own words; the admin panel shows its own
 * language.
 */
export const INVALID_PHONE_NUMBER = 'Invalid phone number'

/**
 * Returns a valid number as the library reads it, resolved against `country`
 * where it has no `+`; undefined otherwise.
 */
const parsePhone = (
  value: string,
  country: string,
): PhoneNumber | undefined => {
  const trimmed = value.trim()
  if (!trimmed || !isValidPhoneNumber(trimmed, country as CountryCode)) {
    return undefined
  }
  try {
    return parsePhoneNumberWithError(trimmed, country as CountryCode)
  } catch {
    return undefined
  }
}

/**
 * Returns a number as E.164 (`+13125550134`), however it was written: one
 * without a `+` resolves against `country` (ISO 3166-1 alpha-2), one with it on
 * its own; `undefined` where it is not a valid number.
 */
export const normalizePhoneNumber = (
  value: string,
  country: string,
): string | undefined => parsePhone(value, country)?.number

/**
 * Returns a stored number in international format, for reading; as stored
 * where it does not parse.
 */
export const formatPhoneDisplay = (value: string): string => {
  try {
    return parsePhoneNumberWithError(value).formatInternational()
  } catch {
    return value
  }
}

type NumberOptions = {
  defaultCountry: () => string
  name?: string
  required?: boolean
  unique?: boolean
}

/**
 * Returns a phone number as one text column holding E.164 on every write
 * path: a number the app's `defaultCountry` (read on each write) or its own
 * `+` makes valid is stored normalized, and any other is refused with
 * `INVALID_PHONE_NUMBER`. With `unique`, the column is unique and indexed.
 */
export const phoneNumberField = ({
  defaultCountry,
  name = 'number',
  required,
  unique,
}: NumberOptions): TextField => ({
  name,
  type: 'text',
  label: translateLabel('payload-fields:phoneNumber'),
  required,
  ...(unique ? { index: true, unique: true } : {}),
  // Payload's own check for an empty value, which a custom `validate` replaces.
  validate: (value, options) =>
    !value
      ? text(value, options)
      : isValidPhoneNumber(value, defaultCountry() as CountryCode) ||
        options.req.t('payload-fields:invalidPhoneNumber' as never),
  hooks: {
    // A Local API write may skip `validate`; what does not parse stays as
    // typed, for `validate` to refuse.
    beforeChange: [
      ({ value }) =>
        typeof value === 'string' && value
          ? (normalizePhoneNumber(value, defaultCountry()) ?? value)
          : value,
    ],
  },
})

/**
 * Returns a hook that sets a part read from the row's `number` as written:
 * Payload calls a row's `beforeChange` hooks before it stores any of their
 * values, so each part parses the number on its own and an extension typed in
 * it is still there.
 */
const setPartFromNumber =
  (
    defaultCountry: () => string,
    part: (phone: PhoneNumber | undefined, value: unknown) => unknown,
  ): FieldHook =>
  ({ siblingData, value }) => {
    const { number } = (siblingData ?? {}) as { number?: unknown }
    return part(
      typeof number === 'string'
        ? parsePhone(number, defaultCountry())
        : undefined,
      value,
    )
  }

/**
 * Returns the number with its parts beside it, the value contract of the
 * community's advanced phone field as flat `text` siblings: `number` (as
 * `phoneNumberField`, named `number`), and set from it on every write the
 * read-only `country` (ISO 3166-1 alpha-2), `ext` (typed, or read from the
 * number) and a hidden `nationalNumber`. A reader takes the parts with no
 * second parse; a number from another country is typed with its `+`.
 */
export const phoneFields = ({
  placeholder,
  ...options
}: Omit<NumberOptions, 'name'> & { placeholder?: string }): TextField[] => [
  { ...phoneNumberField(options), admin: { placeholder, width: '40%' } },
  {
    name: 'country',
    type: 'text',
    label: translateLabel('payload-fields:phoneCountry'),
    admin: {
      description: translateLabel('payload-fields:phoneCountryDescription'),
      readOnly: true,
      width: '10%',
    },
    hooks: {
      beforeChange: [
        setPartFromNumber(
          options.defaultCountry,
          (phone) => phone?.country ?? null,
        ),
      ],
    },
  },
  {
    name: 'ext',
    type: 'text',
    label: translateLabel('payload-fields:phoneExt'),
    maxLength: 10,
    admin: { width: '10%' },
    hooks: {
      beforeChange: [
        setPartFromNumber(
          options.defaultCountry,
          (phone, value) => phone?.ext ?? value,
        ),
      ],
    },
  },
  {
    name: 'nationalNumber',
    type: 'text',
    admin: { hidden: true },
    hooks: {
      beforeChange: [
        setPartFromNumber(
          options.defaultCountry,
          (phone) => phone?.nationalNumber ?? null,
        ),
      ],
    },
  },
]
