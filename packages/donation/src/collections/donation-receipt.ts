import {
  APIError,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeValidateHook,
  type Field,
  type Payload,
} from 'payload'

import { getId } from '@pravahaone/shared'

import { isReceiptedByOrganization, type DonationReceipt } from '../lib/receipt'
import { getIssuerById, getIssuer } from '../server/issuer'
import { getLegalEntity } from '../server/locations'
import { LEGAL_ENTITIES_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import type { Donation } from '../types'
import type { LegalEntity } from '../types.fallback'

/**
 * The options of `receiptedBy`: who gives the donor the tax receipt. The
 * organization receipts by a legal entity, the location's unless staff enter
 * another as the accounts have it, and what they enter holds. A giving
 * platform that is the charity of record, or a donor-advised fund, receipts
 * its own: the organization gives no receipt and its annual letter leaves the
 * donation out.
 */
const RECEIPTED_BY = [
  { label: tr('donation:receipt.byOrganization'), value: 'organization' },
  { label: tr('donation:receipt.byGivingPlatform'), value: 'giving-platform' },
  {
    label: tr('donation:receipt.byDonorAdvisedFund'),
    value: 'donor-advised-fund',
  },
] as const

/**
 * Returns the legal entity that receipts a donation, by the rule of
 * `getReceiptingEntityId`; `null` where somebody else receipts it.
 */
export const getReceiptingEntity = async (
  payload: Payload,
  donation: DonationReceipt,
  options: Parameters<typeof getIssuer>[2] = {},
): Promise<LegalEntity | null> => {
  if (!isReceiptedByOrganization(donation)) return null
  const entered = getId(donation.receiptingEntity)
  const entity = entered ? await getIssuerById(payload, entered, options) : null
  return entity ?? getIssuer(payload, donation.location, options)
}

/**
 * Returns the name a donor reads for whoever else receipts a donation: the
 * one entered, else `names`' word for the kind of receipter.
 */
export const getOtherReceipterName = (
  donation: DonationReceipt,
  names: { donorAdvisedFund: string; givingPlatform: string; other: string },
): string =>
  donation.receiptedByName?.trim() ||
  (donation.receiptedBy === 'donor-advised-fund'
    ? names.donorAdvisedFund
    : donation.receiptedBy === 'giving-platform'
      ? names.givingPlatform
      : names.other)

/**
 * The fields that say who receipts a donation; `receiptingEntity` only where
 * the app has the location plugin.
 */
export const donationReceiptFields = (places: boolean): Field[] => [
  {
    name: 'receiptedBy',
    type: 'select',
    defaultValue: 'organization',
    options: [...RECEIPTED_BY],
    // Not `required`: every reader takes an empty value for the organization,
    // so a seed or an import need not know the field.
    admin: {
      description: tr('donation:receipt.receiptedByDescription'),
    },
  },
  {
    name: 'receiptedByName',
    type: 'text',
    admin: {
      condition: (data) =>
        Boolean(data?.receiptedBy) && data.receiptedBy !== 'organization',
      description: tr('donation:receipt.nameDescription'),
    },
  },
  ...(places
    ? [
        {
          name: 'receiptingEntity',
          type: 'relationship',
          relationTo: LEGAL_ENTITIES_SLUG,
          admin: {
            condition: (data) =>
              !data?.receiptedBy || data.receiptedBy === 'organization',
            description: tr('donation:receipt.entityDescription'),
          },
        } satisfies Field,
      ]
    : []),
]

/**
 * Sets a donation's receipting entity to its location's legal entity when it
 * is recorded, so that moving a location to another entity later leaves
 * earlier donations as they were receipted. An entity entered is kept; a
 * corrected location, with the entity unchanged, takes the new location's.
 */
export const setReceiptingEntity: CollectionBeforeValidateHook<
  Donation
> = async ({ data, operation, originalDoc, req }) => {
  if (!data) return data
  if (!isReceiptedByOrganization({ ...originalDoc, ...data })) return data
  const location = data.location ?? originalDoc?.location
  const moved =
    operation === 'update' &&
    data.location !== undefined &&
    getId(data.location as never) !== getId(originalDoc?.location as never)
  const entered =
    data.receiptingEntity !== undefined
      ? data.receiptingEntity
      : originalDoc?.receiptingEntity
  const kept = moved
    ? getId(entered as never) !== getId(originalDoc?.receiptingEntity as never)
    : getId(entered as never) !== undefined
  if (kept) return data
  const entity = await getLegalEntity(req.payload, location, { req })
  return entity ? { ...data, receiptingEntity: entity.id } : data
}

/**
 * Empties the receipt field the form hides: a donation somebody else receipts
 * names no legal entity, and one the organization receipts no other name.
 */
export const clearUnusedReceiptFields: CollectionBeforeValidateHook<
  Donation
> = ({ data, originalDoc }) => {
  if (!data) return data
  const receiptedBy = data.receiptedBy ?? originalDoc?.receiptedBy
  if (!receiptedBy || receiptedBy === 'organization') {
    return { ...data, receiptedByName: null }
  }
  return { ...data, receiptingEntity: null }
}

/**
 * Refuses to delete a legal entity that a donation names as its receipting
 * entity: the receipt the donor holds prints its name and tax ID. The plugin
 * adds it to the location plugin's `legal-entities`.
 */
export const assertNoReceiptedDonations: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const receipted = await req.payload.count({
    collection: 'donations',
    overrideAccess: true,
    req,
    where: { receiptingEntity: { equals: id } },
  })
  if (receipted.totalDocs > 0) {
    // server-string: staff — legal entities are kept from the admin panel
    throw new APIError(
      'Donations name this legal entity as the one that receipted them. It cannot be deleted while they do.',
      409,
    )
  }
}
