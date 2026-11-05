import type {
  CollectionSlug,
  Description,
  Field,
  RelationshipFieldSingleValidation,
} from 'payload'

import { readsBookingInternals } from '../access/predicates'
import { WAIVER_SNAPSHOTS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * The waiver document a location, an event or a stay type names: for a
 * location, the one its events and stay types ask where they name none
 * of their own. Its wording is frozen
 * onto the booking's parent the first time it is booked; a change of
 * terms is a new event, never an edit to a document past registrants
 * read.
 */
export const waiverField = ({
  description,
  documents,
  validate,
}: {
  description: Description
  /** The collection the waiver documents live in: content's legal documents. */
  documents: CollectionSlug
  /** What the panel says of the document named, where the owner has a rule for it. */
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
 * Whether a waiver is asked of what is booked here: `ask`, `none`, or
 * nothing to follow the next (`askedWaiver`).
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
 * The frozen wording a booking refers to: a row of `waiver-snapshots`,
 * written by the module when the booking is placed and never edited. A
 * stay booked with an event points at the event's row.
 */
export const waiverSnapshotLinkField = (): Field => ({
  name: 'waiverSnapshot',
  type: 'relationship',
  relationTo: WAIVER_SNAPSHOTS_SLUG,
  index: true,
  access: { update: () => false },
  admin: {
    description: tr('reservation:waiver.snapshotDescription'),
    readOnly: true,
  },
})

/**
 * A booking's acceptance of its waiver: the flag the guest turns on, and
 * the stamps the module writes when it does: when, by whom (the guest, or
 * for a hosted booking the staff member acting for them), in which
 * language it was read, and the hash of the wording read. A member may
 * turn the flag on; the stamps are the module's.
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
      access: { read: readsBookingInternals, update: () => false },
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
