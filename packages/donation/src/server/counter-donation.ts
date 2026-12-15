import { APIError } from 'payload'

import type { DonationRecorder } from '@pravahaone/payload-payment'
import { createRefusalError } from '@pravahaone/shared/payload'

import { resolveDonationLocation } from '../collections/donation-location'
import { getAccountParty } from '../collections/donation-party'
import { isCurrencyCode } from '../lib/currency'
import { DONATIONS_SLUG } from '../slugs'
import type { Location } from '../types.fallback'

/**
 * Records a donation taken in person: completed, entered by the person on the
 * request (Payload sets `createdBy` from it), and with its receipt unsent
 * until staff send it. The payments inbox records a new donation this way, and
 * so does another plugin through the payment plugin's donation recorder. The
 * donation keeps the currency it was made in; a code that is not a currency
 * is refused before anything is written.
 */
export const recordCounterDonation: DonationRecorder = async ({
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
    throw createRefusalError(
      400,
      'donation.refusals.notACurrency',
      `${code.toUpperCase()} is not a currency.`,
      { currency: code.toUpperCase() },
    )
  }
  const party = await getAccountParty(req, donor)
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
      location: await resolveDonationLocation(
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
