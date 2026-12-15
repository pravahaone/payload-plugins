import type { PayloadRequest } from 'payload'

import { getDonationYear } from '../lib/donation-zone'
import {
  isReceiptedByOrganization,
  getReceiptingEntityId,
} from '../lib/receipt'
import type { Donation } from '../types'

/**
 * Returns the instants an annual letter's donations lie between, a day wider
 * on either side: a donation counts toward the year of its day where it was
 * made (`getDonationYear`), at most a day from its UTC date.
 */
export const getAnnualWindow = (
  year: number,
): { end: string; start: string } => ({
  end: new Date(Date.UTC(year + 1, 0, 2)).toISOString(),
  start: new Date(Date.UTC(year, 0, 0)).toISOString(),
})

/**
 * Returns the donations an annual letter totals: the donor's completed ones of
 * that year that its legal entity receipted, never one a giving platform or a
 * donor-advised fund receipts. The letter's code, its stamp and the page that
 * verifies it all count these.
 */
export const getAnnualDonations = async (
  req: PayloadRequest,
  {
    donorId,
    entityId,
    entityIdOf,
    year,
  }: {
    donorId: number | string
    entityId: null | string
    entityIdOf: (location: unknown) => null | string
    year: number
  },
): Promise<Donation[]> => {
  const { end, start } = getAnnualWindow(year)
  // Read as the plugin's type: an app with no generated types gets the
  // fallback type rather than Payload's untyped document.
  const { docs } = await req.payload.find({
    collection: 'donations',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    req,
    where: {
      and: [
        { donor: { equals: donorId } },
        { status: { equals: 'completed' } },
        { donatedAt: { greater_than_equal: start } },
        { donatedAt: { less_than: end } },
      ],
    },
  })
  return (docs as Donation[]).filter(
    (donation) =>
      getDonationYear(donation) === year &&
      isReceiptedByOrganization(donation) &&
      getReceiptingEntityId(donation, entityIdOf) === entityId,
  )
}
