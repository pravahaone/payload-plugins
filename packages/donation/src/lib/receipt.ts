import { idOf } from '@pravahaone/shared'

/**
 * The fields of a donation that say who receipts it; each may be absent on an
 * older donation.
 */
export type DonationReceipt = {
  location?: unknown
  receiptedBy?: null | string
  receiptedByName?: null | string
  receiptingEntity?: unknown
}

/**
 * Returns whether the organization itself receipts the donation, not a giving
 * platform or a donor-advised fund.
 */
export const isOrganizationsOwn = (donation: DonationReceipt): boolean =>
  !donation.receiptedBy || donation.receiptedBy === 'organization'

/**
 * Returns the id of the legal entity that receipts a donation: the one
 * entered, else its location's by `entityIdOf`. `null` for a donation
 * somebody else receipts, and on a site with no entity on file.
 */
export const receiptingEntityIdOf = (
  donation: DonationReceipt,
  entityIdOf: (location: unknown) => null | string,
): null | string =>
  isOrganizationsOwn(donation)
    ? (idOf(donation.receiptingEntity)?.toString() ??
      entityIdOf(donation.location))
    : null
