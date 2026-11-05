import type { CollectionSlug, Field } from 'payload'

import { tr } from '../translations/labels'

/**
 * Who arrived, when, for which session: one row per
 * person per session, appended by the check-in endpoint and by nothing
 * else: the field refuses every write through the API, and the endpoint
 * writes with access overridden. The attendee is the registrant when
 * `partyMember` is empty, otherwise the party row's id; the name is
 * copied at check-in so the record reads on its own after the party is
 * edited. The registration's `status` follows the rows
 * (`deriveAttended`): `attended` while there is at least one.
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
