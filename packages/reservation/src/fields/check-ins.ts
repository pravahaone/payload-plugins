import type { CollectionSlug, Field } from 'payload'

import { tr } from '../translations/labels'

/**
 * The `checkIns` field: who arrived, when, for which session, one entry per
 * person per session. Only the check-in endpoint adds entries, with
 * `overrideAccess`; the field refuses every other write. The attendee is the
 * registrant when `partyMember` is empty, else that party member's id; the name
 * is copied at check-in so it stays readable after the party is edited. The
 * registration's `status` is `attended` while there is an entry
 * (`setAttended`).
 */
export const checkInsField = (users: CollectionSlug): Field => ({
  name: 'checkIns',
  type: 'array',
  access: { create: () => false, update: () => false },
  admin: {
    description: tr('reservation:checkIns.groupDescription'),
    readOnly: true,
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'session',
          type: 'text',
          required: true,
          admin: { description: tr('reservation:checkIns.sessionDescription') },
        },
        {
          name: 'partyMember',
          type: 'text',
          admin: {
            description: tr('reservation:checkIns.partyMemberDescription'),
          },
        },
        { name: 'name', type: 'text', required: true },
      ],
    },
    {
      type: 'row',
      fields: [
        { name: 'at', type: 'date', required: true },
        {
          name: 'by',
          type: 'relationship',
          relationTo: users,
          // Always set by the endpoint, but not required, so erasing a staff
          // account keeps the entry instead of failing.
          admin: { description: tr('reservation:checkIns.byDescription') },
          // Who acted, not who the record is about.
          custom: { excludeFromRecordsRegistry: true },
        },
      ],
    },
  ],
})
