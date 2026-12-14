import { APIError } from 'payload'

import type { GiftRecorder } from '@pravahaone/payload-payment'
import { refuse } from '@pravahaone/shared/payload'

import { donationLocationOrMain } from '../collections/donation-location'
import { accountParty } from '../collections/donation-party'
import { isCurrencyCode } from '../lib/currency'
import { DONATIONS_SLUG } from '../slugs'
import type { Location } from '../types.fallback'

/**
 * A gift taken in person, as a donation: one row, entered by the
 * person on the request (Payload stamps `createdBy` from it), completed, its
 * receipt unsent until whoever keeps the ledger sends it. The payments inbox
 * records a new donation this way, and another module through the payment
 * seam's gift recorder (a house desk's gift beside a stay). A gift is
 * kept in the currency it was made in; a code that is not a currency is
 * refused, in words, before anything is written.
 */
export const recordCounterGift: GiftRecorder = async ({
  amount,
  currency,
  donor,
  givenWith,
  givenWithValue,
  key,
  location,
  method,
  receivedAt,
  reference,
  req,
}) => {
  const code = currency.trim().toLowerCase()
  if (!isCurrencyCode(code)) {
    throw refuse(
      400,
      'donation.refusals.notACurrency',
      `${code.toUpperCase()} is not a currency.`,
      { currency: code.toUpperCase() },
    )
  }
  const party = await accountParty(req, donor)
  if (!party.email) {
    // server-string: staff at the inbox or a desk; an account has an address
    throw new APIError('The donor’s account has no email address.', 400)
  }
  const donation = await req.payload.create({
    collection: DONATIONS_SLUG,
    data: {
      amount,
      currency: code,
      donatedAt: receivedAt,
      ...party,
      email: party.email,
      externalReference: reference?.trim() || key,
      ...(givenWith ? { givenWith } : {}),
      ...(givenWith && givenWithValue ? { givenWithValue } : {}),
      location: await donationLocationOrMain(
        req,
        location as Location['id'] | null | undefined,
      ),
      method,
      // The organization receipts it until staff say a giving platform or a
      // fund does.
      receiptedBy: 'organization',
      receiptSent: false,
      status: 'completed',
    },
    depth: 0,
    overrideAccess: true,
    req,
  })
  return { collection: DONATIONS_SLUG, doc: String(donation.id) }
}
