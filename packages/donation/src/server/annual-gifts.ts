import type { PayloadRequest } from 'payload'

import {
  isOrganizationsOwn,
  receiptingEntityIdOf,
} from '../collections/donation-receipt'
import { giftYearOf } from '../lib/gift-zone'
import type { Donation } from '../types'

/**
 * The instants an annual letter's gifts lie between, a day wide on either
 * side: a gift counts toward the year of its day where it was given
 * (`giftYearOf`), which is UTC's year a day at most apart.
 */
export const annualWindowOf = (
  year: number,
): { end: string; start: string } => ({
  end: new Date(Date.UTC(year + 1, 0, 2)).toISOString(),
  start: new Date(Date.UTC(year, 0, 0)).toISOString(),
})

/**
 * The gifts an annual letter totals: the donor's completed ones of that
 * year that its legal entity receipted, never one a giving platform or a
 * donor-advised fund receipts. The letter's code, its stamp and the page
 * that verifies it all count these.
 */
export const annualGiftsOf = async (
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
  const { end, start } = annualWindowOf(year)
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
      giftYearOf(donation) === year &&
      isOrganizationsOwn(donation) &&
      receiptingEntityIdOf(donation, entityIdOf) === entityId,
  )
}
