import type {
  CollectionSlug,
  Description,
  Field,
  RelationshipFieldSingleValidation,
} from 'payload'

import { canReadBookingInternals } from '../access/predicates'
import { WAIVER_SNAPSHOTS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * The `waiver` field: the waiver document a location, an event or a stay type
 * names; a location's applies to its events and stay types that name none. Its
 * wording is frozen at the first booking (per event, or once per wording for
 * stays), so new terms for an event need a new event.
 */
export const waiverField = ({
  description,
  documents,
  validate,
}: {
  description: Description
  /** The waiver documents' collection: the content plugin's legal documents. */
  documents: CollectionSlug
  /** Validates the named document, where its owner has a rule for it. */
  validate?: RelationshipFieldSingleValidation
}): Field => ({
  name: 'waiver',
  type: 'relationship',
  relationTo: documents,
  ...(validate ? { validate } : {}),
  admin: {
    description,
  },
})

/**
 * The `waiverRule` field: whether a waiver is asked of what is booked here,
 * `ask` or `none`; empty to follow the next level (`askedWaiver`).
 */
export const waiverRuleField = (description: Description): Field => ({
  name: 'waiverRule',
  type: 'select',
  options: [
    { label: tr('reservation:waiver.ruleAsk'), value: 'ask' },
    { label: tr('reservation:waiver.ruleNone'), value: 'none' },
  ],
  admin: {
    description,
  },
})

/**
 * The `waiverSnapshot` field: the frozen wording a booking refers to, a
 * `waiver-snapshots` document the plugin writes with `overrideAccess` when the
 * booking is placed and never edits. A stay booked with an event points at the
 * event's snapshot; a request sets none.
 */
export const waiverSnapshotLinkField = (): Field => ({
  name: 'waiverSnapshot',
  type: 'relationship',
  relationTo: WAIVER_SNAPSHOTS_SLUG,
  index: true,
  access: { create: () => false, update: () => false },
  admin: {
    description: tr('reservation:waiver.snapshotDescription'),
    readOnly: true,
  },
})

/**
 * The `waiver` group: a booking's acceptance of its waiver. The guest sets the
 * flag, and the plugin records when, by whom (the guest, or for a hosted
 * booking the staff member acting for them), in which language it was read, and
 * the hash of the wording read.
 */
export const waiverAcceptanceField = (users: CollectionSlug): Field => ({
  name: 'waiver',
  type: 'group',
  admin: {
    description: tr('reservation:waiver.groupDescription'),
  },
  fields: [
    {
      name: 'accepted',
      type: 'checkbox',
      defaultValue: false,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'acceptedAt',
          type: 'date',
          access: { update: () => false },
          admin: { readOnly: true },
        },
        {
          name: 'locale',
          type: 'text',
          maxLength: 10,
          access: { update: () => false },
          admin: {
            description: tr('reservation:waiver.localeDescription'),
            readOnly: true,
          },
        },
      ],
    },
    {
      name: 'acceptedBy',
      type: 'relationship',
      relationTo: users,
      access: { read: canReadBookingInternals, update: () => false },
      admin: {
        description: tr('reservation:waiver.acceptedByDescription'),
        readOnly: true,
      },
      // Who acted, not who the booking is about.
      custom: { excludeFromRecordsRegistry: true },
    },
    {
      name: 'hash',
      type: 'text',
      access: { update: () => false },
      admin: {
        description: tr('reservation:waiver.hashDescription'),
        readOnly: true,
      },
    },
    {
      name: 'snapshot',
      type: 'relationship',
      relationTo: WAIVER_SNAPSHOTS_SLUG,
      access: { update: () => false },
      admin: {
        description: tr('reservation:waiver.wordingDescription'),
        readOnly: true,
      },
    },
  ],
})
