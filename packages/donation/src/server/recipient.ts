import type { PayloadRequest } from 'payload'

import { idOf, readerZoneOf } from '@pravahaone/shared'

import { donationOptions } from '../options'
import type { Donation } from '../types'

/** Who a gift's mail is for, as the receipt and the refund mail take it. */
export type GiftRecipient = {
  donorEmail: string
  donorMailLocale?: null | string
  donorName: string
  donorTimeZone: string
}

/**
 * A gift's mail goes to the linked account's address where there is one,
 * as the account has it now, else to the address on its row, greeting the
 * name there. Its language and zone are the account's where it says, else
 * the language it was made in and the zone it was made from. The account
 * is read as the server: a webhook has no user, and the account's address
 * and preferences are hidden from most callers.
 */
export const recipientOf = async (
  req: PayloadRequest,
  gift: Pick<
    Donation,
    'donor' | 'email' | 'name' | 'preferredLocale' | 'timeZone'
  >,
): Promise<GiftRecipient> => {
  const id = gift.donor ? idOf(gift.donor) : null
  const account = id
    ? ((await req.payload.findByID({
        collection: donationOptions(req.payload).slugs.users,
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
    donorEmail: account?.email || gift.email,
    donorMailLocale: account?.preferredLocale || gift.preferredLocale,
    donorName: gift.name || account?.name || gift.email,
    donorTimeZone: readerZoneOf(req.payload, {
      deviceTimezone: account?.deviceTimezone || gift.timeZone,
      timezone: account?.timezone,
    }),
  }
}
