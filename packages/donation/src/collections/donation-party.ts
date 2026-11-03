import type {
  CollectionBeforeValidateHook,
  CollectionSlug,
  Field,
  PayloadRequest,
} from 'payload'
import { email } from 'payload/shared'

import { idOf } from '@pravahaone/shared'

import { donationOptions } from '../options'
import type { DonationTranslationKeys } from '../translations'
import { tr } from '../translations/labels'
import type { Donation, RecurringDonation } from '../types'

/**
 * Who a gift is from, on its own row: the address
 * its mail goes to and the name it greets, whoever donated, and the
 * language they donated in. `donor` is the account it is linked to where
 * there is one; a guest donates with none.
 */
export const donationPartyFields = (
  users: CollectionSlug,
  donorDescription: DonationTranslationKeys,
): Field[] => [
  {
    name: 'donor',
    type: 'relationship',
    relationTo: users,
    index: true,
    label: tr('donation:donor'),
    admin: { description: tr(donorDescription) },
    // Not excluded from the profile plugin's records registry: a donation is a
    // record about its donor.
  },
  {
    name: 'email',
    type: 'email',
    required: true,
    index: true,
    admin: { description: tr('donation:donations.emailDescription') },
    // The panel asks it only with no account chosen: on the save,
    // `partyFromDonor` has filled it from the account before this runs.
    validate: (value, options) =>
      email(value, {
        ...options,
        required:
          options.event === 'submit' ||
          !(options.siblingData as { donor?: unknown })?.donor,
      }),
  },
  {
    name: 'name',
    type: 'text',
    admin: { description: tr('donation:donations.nameDescription') },
  },
  {
    name: 'preferredLocale',
    type: 'text',
    admin: {
      description: tr('donation:donations.preferredLocaleDescription'),
      readOnly: true,
    },
  },
]

/**
 * An account's address and name, as a gift linked to it records them. Read
 * as the server: the address is hidden from most callers.
 */
export const accountParty = async (
  req: PayloadRequest,
  id: number | string,
): Promise<{ donor: string; email?: null | string; name?: null | string }> => {
  const account = (await req.payload.findByID({
    collection: donationOptions(req.payload).slugs.users,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
    select: { email: true, name: true },
  })) as null | { email?: null | string; name?: null | string }
  return { donor: String(id), email: account?.email, name: account?.name }
}

/**
 * A row with an account takes the account's address and name where it has
 * none, and where the account is newly chosen and this save gives no
 * others: staff choosing a member in the panel, or correcting whose a
 * gift is.
 */
export const partyFromDonor: CollectionBeforeValidateHook<
  Donation | RecurringDonation
> = async ({ data, originalDoc, req }) => {
  const id = data?.donor ? idOf(data.donor) : null
  if (!id) return data
  const relinked =
    Boolean(originalDoc) && String(idOf(originalDoc?.donor)) !== String(id)
  const kept = (field: 'email' | 'name') =>
    Boolean(data?.[field]) &&
    !(relinked && data?.[field] === originalDoc?.[field])
  if (kept('email') && kept('name')) return data
  const account = await accountParty(req, id)
  return {
    ...data,
    email: kept('email') ? data?.email : account.email,
    name: kept('name') ? data?.name : account.name,
  }
}
