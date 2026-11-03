import type { CollectionConfig } from 'payload'

import { can } from '../access'
import { SUPPRESSIONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/**
 * Why an address is suppressed. The reason drives behavior, not just
 * reporting: `unsubscribed` is reversible by the person themselves, the
 * others are not. Someone who unsubscribed and later opts in again has
 * changed their mind, which they are entitled to do. A hard bounce means the
 * mailbox does not exist, a complaint means they reported the mail as spam,
 * and `erased` and `manual` are standing instructions; none of those is
 * undone by a form submission, and continuing to send in those cases is what
 * gets a sending domain blocklisted.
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
 * Addresses that must not be mailed, keyed on the address rather than a
 * person. Everything else about a subscriber lives on the user record; this
 * does not, because "never mail this address again" has to survive the
 * deletion of the person's account. On the user row a GDPR erasure would
 * destroy it, and the next import would re-add them. It is also the natural
 * home for facts about a mailbox rather than a human: hard bounces and spam
 * complaints belong to the address.
 *
 * Retaining an address in order to honor "do not contact me" is how an
 * objection is complied with, not a breach of it. The record stays minimal:
 * the address, why, and when.
 */
export const Suppressions: CollectionConfig = {
  slug: SUPPRESSIONS_SLUG,
  access: {
    create: can('manageSubscribers'),
    // Deleting a suppression re-enables mailing an address that asked for
    // silence, bounced, or was erased: the most consequential delete in the
    // system, so it has a capability of its own, which no role bundles.
    delete: can('removeSuppressions'),
    read: can('manageSubscribers'),
    update: can('manageSubscribers'),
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
