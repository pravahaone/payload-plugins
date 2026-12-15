import type { Access, CollectionConfig, Where } from 'payload'

import { hasAnyPermission, canManageCredentialsField, nobody } from '../access'
import { groupLabel, tr } from '../translations/labels'

/**
 * Lets the owner read their own rows, to see that a request is pending, and
 * a holder of `manageCredentials` read every row.
 */
const canReadPendingEmailLinks: Access = ({ req }) => {
  const { user } = req
  if (!user) return false
  if (hasAnyPermission(req, 'manageCredentials')) return true
  const own: Where = { owner: { equals: user.id } }
  return own
}

/**
 * The `pending-email-links` collection: a member's requests to add an
 * address, one row each, held until the mailed
 * token redeems it into `users.emails` or it is cancelled or expires. Only
 * the add-email endpoints write here, with `overrideAccess`; the owner may
 * read a row to see a request is pending.
 *
 * An address another account holds gets a row too, so the owner's list
 * says nothing about who holds it. Its `tokenHash` is the hash of a token
 * that was never sent, and redeeming checks the claim again, so that row
 * never adds the address.
 */
export const PendingEmailLinks: CollectionConfig = {
  slug: 'pending-email-links',
  access: {
    create: nobody,
    delete: nobody,
    read: canReadPendingEmailLinks,
    update: nobody,
  },
  admin: {
    defaultColumns: ['address', 'owner', 'tokenExpiresAt'],
    group: groupLabel,
    useAsTitle: 'address',
  },
  fields: [
    {
      name: 'address',
      type: 'email',
      required: true,
      index: true,
      admin: {
        description: tr('profile:pendingLinkAddressDescription'),
        readOnly: true,
      },
    },
    {
      name: 'owner',
      type: 'relationship',
      relationTo: 'users',
      required: true,
      index: true,
      // Not a record about the person, so the records registry skips it.
      custom: { excludeFromRecordsRegistry: true },
      admin: {
        description: tr('profile:pendingLinkOwnerDescription'),
        readOnly: true,
      },
    },
    {
      name: 'tokenHash',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      // The SHA-256 of the mailed token. The owner reads the row, never this.
      access: { read: canManageCredentialsField },
      admin: {
        description: tr('profile:pendingLinkTokenDescription'),
        readOnly: true,
      },
    },
    {
      name: 'tokenExpiresAt',
      type: 'date',
      required: true,
      admin: {
        date: { pickerAppearance: 'dayAndTime' },
        readOnly: true,
      },
    },
  ],
  // A verification token, written by no person; `owner` says whose it is.
  authorship: false,
  versions: false,
}
