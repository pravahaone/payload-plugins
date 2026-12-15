import type {
  CollectionBeforeValidateHook,
  CollectionSlug,
  Field,
  PayloadRequest,
} from 'payload'
import { email } from 'payload/shared'

import { getId } from '@pravahaone/shared'

import { getDonationOptions } from '../options'
import type { DonationTranslationKeys } from '../translations'
import { tr } from '../translations/labels'
import type { Donation, RecurringDonation } from '../types'

/**
 * The fields that say who a donation is from: the email address its mail goes
 * to, the name it greets and the language they donated in. `donor` is the
 * linked account where there is one; a guest donates with none.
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
    // `setDonorFromAccount` has filled it from the account before this runs.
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
 * Returns an account's email and name, as a donation linked to it records
 * them. Reads with `overrideAccess`: most callers may not read the email.
 */
export const getAccountParty = async (
  req: PayloadRequest,
  id: number | string,
): Promise<{ donor: string; email?: null | string; name?: null | string }> => {
  const account = (await req.payload.findByID({
    collection: getDonationOptions(req.payload).slugMap.users,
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
 * Sets a linked donation's email and name from its account where it has none,
 * or where the account is newly chosen and the save gives no others: staff
 * choosing a member in the panel, or correcting who a donation is from.
 */
export const setDonorFromAccount: CollectionBeforeValidateHook<
  Donation | RecurringDonation
> = async ({ data, originalDoc, req }) => {
  const id = data?.donor ? getId(data.donor) : null
  if (!id) return data
  const relinked =
    Boolean(originalDoc) && String(getId(originalDoc?.donor)) !== String(id)
  const kept = (field: 'email' | 'name') =>
    Boolean(data?.[field]) &&
    !(relinked && data?.[field] === originalDoc?.[field])
  if (kept('email') && kept('name')) return data
  const account = await getAccountParty(req, id)
  return {
    ...data,
    email: kept('email') ? data?.email : account.email,
    name: kept('name') ? data?.name : account.name,
  }
}
