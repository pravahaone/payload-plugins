import type { CollectionConfig } from 'payload'

import { normalizeEmail } from '@pravahaone/shared'

import { can } from '../access'
import { SUPPRESSIONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/**
 * The reasons an address is on the do-not-mail list. Only `unsubscribed` is
 * undone by the person's own new opt-in. The others (a hard bounce, a spam
 * complaint, an erasure, a standing instruction) are not, since mailing on
 * after them gets a sending domain blocklisted.
 */
export const SUPPRESSION_REASONS = [
  {
    label: tr('subscription:suppressions.reasonUnsubscribed'),
    value: 'unsubscribed',
  },
  { label: tr('subscription:suppressions.reasonBounced'), value: 'bounced' },
  {
    label: tr('subscription:suppressions.reasonComplained'),
    value: 'complained',
  },
  { label: tr('subscription:suppressions.reasonErased'), value: 'erased' },
  { label: tr('subscription:suppressions.reasonManual'), value: 'manual' },
] as const

/** Reasons a fresh, explicit opt-in may not override. */
export const HARD_SUPPRESSION_REASONS = [
  'bounced',
  'complained',
  'erased',
  'manual',
] as const

/**
 * The `suppressions` collection, the do-not-mail list, by address: kept apart
 * from accounts so that it outlives an erased account and a later import
 * cannot add the address again. Keeping an address to honor "do not contact
 * me" complies with the objection; a document holds only the address, the
 * reason, a note and its dates.
 */
export const Suppressions: CollectionConfig = {
  slug: SUPPRESSIONS_SLUG,
  access: {
    create: can('manageSubscribers'),
    // Deleting or editing a suppression lets mail reach the address again,
    // so both need a permission of their own.
    delete: can('removeSuppressions'),
    read: can('manageSubscribers'),
    update: can('removeSuppressions'),
  },
  admin: {
    defaultColumns: ['email', 'reason', 'createdAt'],
    description: tr('subscription:suppressions.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'email',
  },
  fields: [
    {
      name: 'email',
      type: 'email',
      required: true,
      unique: true,
      index: true,
      admin: {
        description: tr('subscription:suppressions.emailDescription'),
      },
      // Stored as every lookup compares it: one typed with capitals by hand
      // would match nothing, and the address would be mailed.
      hooks: {
        beforeValidate: [
          ({ value }) =>
            typeof value === 'string' ? normalizeEmail(value) : value,
        ],
      },
    },
    {
      name: 'reason',
      type: 'select',
      required: true,
      options: [...SUPPRESSION_REASONS],
      admin: {
        description: tr('subscription:suppressions.reasonDescription'),
      },
    },
    {
      name: 'note',
      type: 'text',
      admin: {
        description: tr('subscription:suppressions.noteDescription'),
      },
    },
  ],
  timestamps: true,
  versions: false,
}
