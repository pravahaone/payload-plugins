import type {
  ArrayField,
  FieldAccess,
  PayloadRequest,
  TextFieldSingleValidation,
} from 'payload'

import {
  addressFields,
  addressValidation,
  coordinatesField,
  googleAddressComponents,
  placeIdFields,
  type AddressComponent,
} from '@pravahaone/payload-fields/address'
import { phoneFields } from '@pravahaone/payload-fields/phone'

import { tr } from '../translations/labels'

type Rows = Record<
  string,
  { isPrimary?: boolean; label?: string }[] | undefined
>

/** Returns a label as two rows are compared by: "Home" and " home" are one. */
const labelKey = (label: unknown): string =>
  typeof label === 'string' ? label.trim().toLowerCase() : ''

/**
 * Returns a refusal in the request's language. In English it is the sentence in
 * `field-sentences.ts`, which a page asks for and maps to its own words.
 */
const refusal = (req: PayloadRequest, key: string): string =>
  req.t(`profile:${key}` as never)

/**
 * Returns a validator that refuses a label used twice in its array; an empty
 * one never collides.
 */
const uniqueLabel =
  (array: string): TextFieldSingleValidation =>
  (value, { data, req }) =>
    !labelKey(value) ||
    ((data as Rows)?.[array] ?? []).filter(
      (row) => labelKey(row.label) === labelKey(value),
    ).length < 2 ||
    refusal(req, 'contact.labelTaken')

/** Refuses a second primary row in the array; none is allowed. */
const onePrimary = (
  array: string,
  taken: string,
  value: unknown,
  { data, req }: { data: unknown; req: PayloadRequest },
): string | true =>
  !value ||
  ((data as Rows)?.[array] ?? []).filter((row) => row.isPrimary).length < 2 ||
  refusal(req, taken)

/**
 * Returns a member's postal addresses, one labeled row each with a search above
 * it and the validate action below it, the app's own where it gives one, else
 * Google's; at most one is primary. Every row has every country's parts, the
 * postal code held to the row's country.
 */
export const addressesField = ({
  check,
  defaultCountry,
  google,
  maxRows,
  search,
}: {
  check?: AddressComponent
  defaultCountry: string
  google: { apiKey?: string; uspsCass?: boolean }
  maxRows: number
  search?: AddressComponent
}): ArrayField => {
  const builtIn = googleAddressComponents(google)
  const lookup = addressValidation({
    check: check ?? builtIn.check,
    search: search ?? builtIn.search,
  })
  return {
    name: 'addresses',
    type: 'array',
    maxRows,
    fields: [
      lookup.search,
      {
        type: 'row',
        fields: [
          {
            // Optional: the member's form neither collects nor shows one.
            name: 'label',
            type: 'text',
            validate: uniqueLabel('addresses'),
            admin: { width: '25%' },
          },
          ...addressFields({ defaultCountry: () => defaultCountry }),
          {
            name: 'isPrimary',
            type: 'checkbox',
            defaultValue: false,
            label: tr('profile:contact.addressPrimary'),
            admin: {
              width: '10%',
              description: tr('profile:contact.addressPrimaryDescription'),
            },
            validate: (value, options) =>
              onePrimary(
                'addresses',
                'contact.addressOnePrimary',
                value,
                options,
              ),
          },
          ...placeIdFields(),
          coordinatesField(),
          ...lookup.columns,
        ],
      },
      lookup.check,
    ],
    admin: {
      initCollapsed: true,
      components: {
        // A row in the app's own country is labeled without it.
        RowLabel: {
          clientProps: { defaultCountry },
          path: '@pravahaone/payload-fields/address/client#AddressRowLabel',
        },
      },
    },
  }
}

/**
 * Returns a member's phone numbers, one labeled row each, stored as E.164 and
 * unique across accounts (a number is a claim). Only the phone endpoints set
 * the verification fields, after a code is consumed, and `setPhoneVerification`
 * restores them on a member write; only a verified row may be primary, and at
 * most one is. `smsConsent` is the member's consent to texts at that number,
 * which `setSmsConsent` writes.
 */
export const phonesField = ({
  defaultCountry,
  maxRows,
  verificationAccess,
}: {
  defaultCountry: string
  maxRows: number
  /**
   * Who may set the verification fields by hand, for a number verified
   * outside the plugin.
   */
  verificationAccess: FieldAccess
}): ArrayField => ({
  name: 'phones',
  type: 'array',
  maxRows,
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'label',
          type: 'text',
          validate: uniqueLabel('phones'),
          admin: { width: '25%' },
        },
        // The E.164 hook runs before the write, so the index sees one shape.
        // Not unique: an unverified number claims nothing, and two accounts
        // may type one; `verifyPhoneEndpoint` lets one account verify it.
        ...phoneFields({
          defaultCountry: () => defaultCountry,
          placeholder: '(555) 555-0134',
          required: true,
        }).map((field) =>
          field.name === 'number' ? { ...field, index: true } : field,
        ),
        {
          name: 'isPrimary',
          type: 'checkbox',
          defaultValue: false,
          label: tr('profile:contact.phonePrimary'),
          admin: {
            width: '10%',
            description: tr('profile:contact.phonePrimaryDescription'),
          },
          validate: (value, options) =>
            value && !(options.siblingData as { verified?: boolean })?.verified
              ? refusal(options.req, 'contact.phonePrimaryNeedsVerified')
              : onePrimary('phones', 'contact.phoneOnePrimary', value, options),
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'verified',
          type: 'checkbox',
          defaultValue: false,
          access: { update: verificationAccess },
          admin: {
            description: tr('profile:contact.verifiedDescription'),
            width: '30%',
          },
        },
        {
          name: 'verifiedAt',
          type: 'date',
          access: { update: verificationAccess },
          admin: {
            date: { pickerAppearance: 'dayAndTime' },
            readOnly: true,
            width: '35%',
          },
        },
        {
          name: 'verificationRequestedAt',
          type: 'date',
          access: { update: verificationAccess },
          admin: {
            description: tr(
              'profile:contact.verificationRequestedAtDescription',
            ),
            date: { pickerAppearance: 'dayAndTime' },
            readOnly: true,
            width: '35%',
          },
        },
      ],
    },
    // Written by `setSmsConsent` alone, from the member's own save.
    {
      name: 'smsConsent',
      type: 'group',
      label: tr('profile:contact.smsConsent'),
      admin: { description: tr('profile:contact.smsConsentDescription') },
      fields: [
        {
          name: 'agreed',
          type: 'checkbox',
          label: tr('profile:contact.smsConsentAgreed'),
          defaultValue: false,
          admin: { readOnly: true },
        },
        {
          name: 'agreedAt',
          type: 'date',
          label: tr('profile:contact.smsConsentAgreedAt'),
          admin: { date: { pickerAppearance: 'dayAndTime' }, readOnly: true },
        },
        {
          name: 'locale',
          type: 'text',
          label: tr('profile:contact.smsConsentLanguage'),
          admin: { readOnly: true },
        },
        {
          name: 'words',
          type: 'textarea',
          label: tr('profile:contact.smsConsentWords'),
          admin: { readOnly: true },
        },
      ],
    },
  ],
  admin: {
    initCollapsed: true,
    components: {
      RowLabel: '@pravahaone/payload-fields/phone/client#PhoneRowLabel',
    },
  },
})
