import type {
  CollectionBeforeDeleteHook,
  CollectionConfig,
  TextField,
  TextFieldSingleValidation,
} from 'payload'
import { APIError } from 'payload'

import { addressFields } from '@pravahaone/payload-fields/address'
import { dataURLField } from '@pravahaone/payload-fields/data-url'
import { encryptedField } from '@pravahaone/payload-fields/encrypted'

import { anyone, can, canFieldLevel } from '../access'
import type { ResolvedLocationOptions } from '../options'
import { LEGAL_ENTITIES_SLUG, LOCATIONS_SLUG } from '../slugs'
import { everyLanguage, tr } from '../translations/labels'

// server-strings: staff — legal entities are kept from the admin panel

/** A legal entity a location still names is not deleted from under it. */
const refuseWhileNamed: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const naming = await req.payload.count({
    collection: LOCATIONS_SLUG,
    overrideAccess: true,
    req,
    where: { legalEntity: { equals: id } },
  })
  if (naming.totalDocs > 0) {
    throw new APIError(
      'A location still belongs to this legal entity. Give the location another one first.',
      409,
    )
  }
}

/**
 * Composited server-side into a per-letter stamp that carries the letter's
 * verification code, never offered to a donor as a file of its own: kept in
 * its row, encrypted, and named only to those who keep the legal entities.
 * Transparent PNG recommended.
 */
const signatureField = ({
  crypto,
  signatures,
}: ResolvedLocationOptions): TextField => {
  const field = encryptedField(
    dataURLField({
      name: 'signature',
      label: tr('location:signature'),
      normalize: signatures.normalize,
    }),
    { keys: () => crypto.encryptionKeys },
  )
  return {
    ...field,
    access: { read: canFieldLevel('manageLegalEntities') },
    admin: { ...field.admin, description: tr('location:signatureDescription') },
  }
}

/**
 * A legal entity: what a receipt, a tax letter or any official document
 * prints as who received the money. An organization may be one
 * legal entity or several, and a legal entity may cover several locations;
 * each location names its own, and revenue is counted by location, which is
 * finer. Public to read: every field here but the signature is printed on
 * documents handed to the public.
 *
 * Nothing is required beyond the name, so a fresh site can save the
 * record before its legal wording is settled; the letter endpoint is where
 * "missing" becomes an error. Not localized: a compliance document does not
 * vary by the reader's locale.
 */
export const legalEntities = (
  options: ResolvedLocationOptions,
): CollectionConfig => ({
  slug: LEGAL_ENTITIES_SLUG,
  access: {
    create: can('manageLegalEntities'),
    delete: can('manageLegalEntities'),
    read: anyone,
    update: can('manageLegalEntities'),
  },
  admin: {
    defaultColumns: ['legalName', 'taxId'],
    description: tr('location:legalEntitiesDescription'),
    group: everyLanguage((file) => file.location.group),
    useAsTitle: 'legalName',
  },
  // A location or a receipt that populates its entity never fetches the
  // image, nor decrypts it.
  defaultPopulate: { signature: false },
  fields: [
    {
      name: 'legalName',
      type: 'text',
      required: true,
      admin: {
        description: tr('location:legalNameDescription'),
      },
    },
    {
      // Any country's tax number; one for an entity in the United States
      // is its EIN, held to that form.
      name: 'taxId',
      type: 'text',
      maxLength: 50,
      admin: {
        description: tr('location:taxIdDescription'),
      },
      validate: ((value, { req, siblingData }) =>
        !value ||
        (siblingData as { mailingAddress?: { country?: unknown } })
          ?.mailingAddress?.country !== 'US' ||
        /^\d{2}-\d{7}$/.test(value) ||
        req.t('location:taxIdInvalidUs' as never)) as TextFieldSingleValidation,
    },
    {
      // One address, as a location's: its country's parts, the postal code
      // held to that country.
      name: 'mailingAddress',
      type: 'group',
      admin: {
        description: tr('location:mailingAddressDescription'),
      },
      fields: [
        {
          type: 'row',
          fields: addressFields({
            defaultCountry: () => options.address.defaultCountry,
          }),
        },
      ],
    },
    {
      // The entity's tax status, for the sentence said of it: a status the
      // plugin words in every language, or `other`, with the entity's own
      // sentence, since a status is particular to a country and its law.
      name: 'taxStatus',
      type: 'select',
      options: [
        { label: tr('location:taxStatusUs501c3'), value: 'us-501c3' },
        { label: tr('location:taxStatusOther'), value: 'other' },
      ],
      admin: {
        description: tr('location:taxStatusDescription'),
      },
    },
    {
      name: 'religiousBenefitsOnly',
      type: 'checkbox',
      defaultValue: false,
      label: tr('location:religiousBenefitsOnly'),
      admin: {
        condition: (data) => data?.taxStatus === 'us-501c3',
        description: tr('location:religiousBenefitsOnlyDescription'),
      },
    },
    {
      name: 'taxStatement',
      type: 'textarea',
      localized: true,
      admin: {
        description: tr('location:taxStatementDescription'),
      },
    },
    {
      // Not localized, like the rest of what a letter prints: a compliance
      // document does not vary by the reader's locale.
      name: 'acknowledgment',
      type: 'textarea',
      admin: {
        description: tr('location:acknowledgmentDescription'),
      },
    },
    signatureField(options),
    {
      name: 'signatoryName',
      type: 'text',
      admin: { description: tr('location:signatoryNameDescription') },
    },
    {
      name: 'signatoryTitle',
      type: 'text',
      admin: {
        description: tr('location:signatoryTitleDescription'),
      },
    },
  ],
  hooks: { beforeDelete: [refuseWhileNamed] },
  timestamps: true,
  versions: false,
})
