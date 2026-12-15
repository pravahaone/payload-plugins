import type { PayloadRequest } from 'payload'

import { getId, getReaderTimezone } from '@pravahaone/shared'

import { getDonationOptions } from '../options'
import type { Donation } from '../types'

/** The recipient of a donation's email, for receipt and refund emails. */
export type DonationRecipient = {
  donorEmail: string
  donorMailLocale?: null | string
  donorName: string
  donorTimezone: string
}

/**
 * Returns the recipient of a donation's email: the linked account's current
 * address where there is one, else the donation's, greeting the donation's
 * name. The language and time zone are the account's where it sets them, else
 * those the donation was made in. Reads the account with `overrideAccess`: a
 * webhook has no user, and most callers may not read an account's email.
 */
export const getRecipient = async (
  req: PayloadRequest,
  donation: Pick<
    Donation,
    'donor' | 'email' | 'name' | 'preferredLocale' | 'timezone'
  >,
): Promise<DonationRecipient> => {
  const id = donation.donor ? getId(donation.donor) : null
  const account = id
    ? ((await req.payload.findByID({
        collection: getDonationOptions(req.payload).slugMap.users,
        depth: 0,
        disableErrors: true,
        id,
        overrideAccess: true,
        req,
        select: {
          deviceTimezone: true,
          email: true,
          name: true,
          preferredLocale: true,
          timezone: true,
        },
      })) as null | {
        deviceTimezone?: null | string
        email?: null | string
        name?: null | string
        preferredLocale?: null | string
        timezone?: null | string
      })
    : null
  return {
    donorEmail: account?.email || donation.email,
    donorMailLocale: account?.preferredLocale || donation.preferredLocale,
    donorName: donation.name || account?.name || donation.email,
    donorTimezone: getReaderTimezone(req.payload, {
      deviceTimezone: account?.deviceTimezone || donation.timezone,
      timezone: account?.timezone,
    }),
  }
}
