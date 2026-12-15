import type { Field } from 'payload'

import { canManageCredentialsField } from '../access'
import { MEMBER_RELATIONSHIP_TYPES } from '../lib/relationship-types'
import { MAX_PENDING_INVITATIONS } from '../lib/row-limits'
import { tr } from '../translations/labels'
import { normalizeStoredEmail } from './email-group'

const TYPE_LABELS = {
  children: tr('profile:relationshipTypeChildren'),
  parent: tr('profile:relationshipTypeParent'),
  relatedTo: tr('profile:relationshipTypeRelatedTo'),
  sibling: tr('profile:relationshipTypeSibling'),
  spouse: tr('profile:relationshipTypeSpouse'),
}

/**
 * Returns the invitations a member has sent to record a relationship, waiting
 * to be accepted: what the invited person would be to the member, the address
 * it was mailed to (none for a copied link), the token's hash and its expiry.
 * Only the invitation endpoints write the rows; the member reads them, never
 * the hash. A row goes when it is accepted, declined, withdrawn or expires.
 */
export const relationshipInvitationsField = (): Field => ({
  name: 'relationshipInvitations',
  type: 'array',
  maxRows: MAX_PENDING_INVITATIONS,
  labels: {
    plural: tr('profile:relationshipInvitations'),
    singular: tr('profile:relationshipInvitation'),
  },
  access: {
    create: canManageCredentialsField,
    update: canManageCredentialsField,
  },
  admin: {
    description: tr('profile:relationshipInvitationsDescription'),
    initCollapsed: true,
    readOnly: true,
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'type',
          type: 'select',
          required: true,
          options: MEMBER_RELATIONSHIP_TYPES.map((value) => ({
            label: TYPE_LABELS[value],
            value,
          })),
          admin: { width: '40%' },
        },
        {
          name: 'email',
          type: 'email',
          hooks: { beforeChange: [normalizeStoredEmail] },
          admin: { width: '60%' },
        },
      ],
    },
    {
      // The SHA-256 of the link's token, hidden as Payload hides its own
      // tokens; read with `showHiddenFields`.
      name: 'tokenHash',
      type: 'text',
      hidden: true,
      index: true,
      access: { read: canManageCredentialsField },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'invitedAt',
          type: 'date',
          required: true,
          admin: { date: { pickerAppearance: 'dayAndTime' }, width: '50%' },
        },
        {
          name: 'expiresAt',
          type: 'date',
          required: true,
          admin: { date: { pickerAppearance: 'dayAndTime' }, width: '50%' },
        },
      ],
    },
  ],
})
