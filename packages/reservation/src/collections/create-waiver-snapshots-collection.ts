import type { CollectionConfig, CollectionSlug } from 'payload'

import { can, nobody } from '../access/predicates'
import { EVENTS_SLUG, WAIVER_SNAPSHOTS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/**
 * Returns the `waiver-snapshots` collection: a waiver's wording as it stood
 * when something was first booked against it, with its legal document, version
 * label, effective date, title and body in every locale that had text, and a
 * hash that every acceptance records. One per event, written at its first
 * registration; stays booked alone share one per wording, and a stay booked
 * with an event shares the event's.
 *
 * It is a collection rather than a group on the event because events have
 * drafts, and the plugin's write to an event would publish whatever an editor
 * had pending. Staff who manage bookings or events read it; nothing edits it.
 * `documents` is the slug of the content plugin's legal documents.
 */
export const createWaiverSnapshotsCollection = (
  documents: CollectionSlug,
): CollectionConfig => ({
  slug: WAIVER_SNAPSHOTS_SLUG,
  access: {
    create: nobody,
    delete: nobody,
    read: can('manageBookings', 'manageEvents'),
    update: nobody,
  },
  admin: {
    defaultColumns: ['event', 'version', 'frozenAt', 'hash'],
    description: tr('reservation:waiverSnapshots.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'hash',
  },
  fields: [
    {
      name: 'event',
      type: 'relationship',
      relationTo: EVENTS_SLUG,
      index: true,
      unique: true,
      admin: {
        description: tr('reservation:waiverSnapshots.eventDescription'),
      },
    },
    {
      name: 'document',
      type: 'relationship',
      relationTo: documents,
      index: true,
      admin: {
        description: tr('reservation:waiverSnapshots.documentDescription'),
      },
    },
    {
      type: 'row',
      fields: [
        { name: 'version', type: 'text' },
        { name: 'effectiveDate', type: 'date' },
        { name: 'frozenAt', type: 'date', required: true },
      ],
    },
    {
      name: 'hash',
      type: 'text',
      required: true,
      index: true,
      admin: {
        description: tr('reservation:waiverSnapshots.hashDescription'),
      },
    },
    {
      name: 'content',
      type: 'json',
      required: true,
      admin: {
        description: tr('reservation:waiverSnapshots.contentDescription'),
      },
    },
  ],
  // A snapshot is written in the first booker's request, so `createdBy` would
  // name them on a text every later booking shares. Each acceptance records
  // who accepted.
  authorship: false,
  versions: false,
})
