import {
  APIError,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeValidateHook,
  type Field,
  type Payload,
} from 'payload'

import { idOf } from '@pravahaone/shared'

import { readIssuerById, readIssuer } from '../server/issuer'
import { readLegalEntity } from '../server/places'
import { LEGAL_ENTITIES_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import type { Donation } from '../types'
import type { LegalEntity } from '../types.fallback'

/**
 * Who gives the donor the tax receipt for a donation.
 *
 * Usually the organization, by one of its legal entities: the entity of the
 * donation's location unless whoever keeps the ledger names another. They enter
 * what the accounting ledger says, and what they enter holds: this module is
 * a projection of that ledger for the donor to read, not the source of
 * truth. A gift made out to one entity and marked for another's
 * location is counted for that location and receipted by whichever
 * entity the books have it under.
 *
 * Sometimes somebody else: a giving platform that is the charity of record
 * (PayPal Giving Fund), a donor-advised fund. The money reaches the
 * organization as a grant, the donor is thanked, and the organization gives
 * no receipt and counts no line of its annual letter for it.
 */
const RECEIPTED_BY = [
  { label: tr('donation:receipt.byOrganization'), value: 'organization' },
  { label: tr('donation:receipt.byGivingPlatform'), value: 'giving-platform' },
  {
    label: tr('donation:receipt.byDonorAdvisedFund'),
    value: 'donor-advised-fund',
  },
] as const

/** What the receipt email calls another receipter when the row names none. */
const OTHER_RECEIPTERS: Record<string, string> = {
  'donor-advised-fund': 'a donor-advised fund',
  'giving-platform': 'a giving platform',
}

/** What of a donation says who receipts it; every part may be absent on an old row. */
export type DonationReceipt = {
  location?: unknown
  receiptedBy?: null | string
  receiptedByName?: null | string
  receiptingEntity?: unknown
}

/** True if the organization itself receipts the donation. */
export const isOrganizationsOwn = (donation: DonationReceipt): boolean =>
  !donation.receiptedBy || donation.receiptedBy === 'organization'

/**
 * The id of the legal entity that receipts a donation: the one entered, else
 * the donation's location's by `entityIdOf` (`readIssuersByLocation`). `null`
 * for a donation somebody else receipts, and on a site with no entity on file.
 */
export const receiptingEntityIdOf = (
  donation: DonationReceipt,
  entityIdOf: (location: unknown) => null | string,
): null | string =>
  isOrganizationsOwn(donation)
    ? (idOf(donation.receiptingEntity)?.toString() ??
      entityIdOf(donation.location))
    : null

/** The same, as the record, for one donation. */
export const receiptingEntityOf = async (
  payload: Payload,
  donation: DonationReceipt,
  options: Parameters<typeof readIssuer>[2] = {},
): Promise<LegalEntity | null> => {
  if (!isOrganizationsOwn(donation)) return null
  const entered = idOf(donation.receiptingEntity)
  const entity = entered
    ? await readIssuerById(payload, entered, options)
    : null
  return entity ?? readIssuer(payload, donation.location, options)
}

/** The name a donor reads for whoever else receipts a donation. */
export const otherReceipterName = (donation: DonationReceipt): string =>
  donation.receiptedByName?.trim() ||
  OTHER_RECEIPTERS[donation.receiptedBy ?? ''] ||
  'another organization'

/** The three fields, for a donation; the entity only where the site keeps legal entities. */
export const donationReceiptFields = (places: boolean): Field[] => [
  {
    name: 'receiptedBy',
    type: 'select',
    defaultValue: 'organization',
    options: [...RECEIPTED_BY],
    // Not `required`: a default does the work, and every reader takes an
    // empty value for the organization, so nothing that writes a donation (the
    // seed, a site's own import) has to know the field exists.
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
 * The organization's own gift names, from when it is recorded, the legal
 * entity of its location, so a location later moved to another entity
 * leaves the gifts it already took where they were receipted. An entity
 * entered holds; a corrected location, with the entity left as it was,
 * takes the new location's. Rows stored before this read the location's
 * entity live, as they did. Only where the site keeps legal entities.
 */
export const stampReceiptingEntity: CollectionBeforeValidateHook<
  Donation
> = async ({ data, operation, originalDoc, req }) => {
  if (!data) return data
  if (!isOrganizationsOwn({ ...originalDoc, ...data })) return data
  const location = data.location ?? originalDoc?.location
  const moved =
    operation === 'update' &&
    data.location !== undefined &&
    idOf(data.location as never) !== idOf(originalDoc?.location as never)
  const entered =
    data.receiptingEntity !== undefined
      ? data.receiptingEntity
      : originalDoc?.receiptingEntity
  const kept = moved
    ? idOf(entered as never) !== idOf(originalDoc?.receiptingEntity as never)
    : idOf(entered as never) !== undefined
  if (kept) return data
  const entity = await readLegalEntity(req.payload, location, { req })
  return entity ? { ...data, receiptingEntity: entity.id } : data
}

/**
 * A donation somebody else receipts names none of our entities, and one we
 * receipt carries nobody else's name: the fields hidden on the form are
 * emptied, so a row never says two things.
 */
export const keepReceiptCoherent: CollectionBeforeValidateHook<Donation> = ({
  data,
  originalDoc,
}) => {
  if (!data) return data
  const receiptedBy = data.receiptedBy ?? originalDoc?.receiptedBy
  if (!receiptedBy || receiptedBy === 'organization') {
    return { ...data, receiptedByName: null }
  }
  return { ...data, receiptingEntity: null }
}

/**
 * A legal entity a donation names as its receipter is not deleted from under
 * it: the receipt a donor already holds says that name and that tax ID. Put on
 * the location module's collection by this module's plugin, since only this
 * module knows donations exist.
 */
export const refuseWhileItReceiptsDonations: CollectionBeforeDeleteHook =
  async ({ id, req }) => {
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
