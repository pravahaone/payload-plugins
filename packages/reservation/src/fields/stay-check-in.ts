import type { CollectionSlug, Field } from 'payload'

import { readsBookingInternals } from '../access/predicates'
import { tr } from '../translations/labels'

/**
 * When a stay's guest came and left, and who said so: stamped by the house
 * desk, and on departure by whichever door closes
 * the stay (`stampCheckOut`). Read-only everywhere: a stamp is the desk's
 * record, never typed in. Who stamped is staff's to read.
 */
export const stayCheckInStampFields = (users: CollectionSlug): Field[] =>
  (['checkedIn', 'checkedOut'] as const).flatMap((stamp): Field[] => [
    {
      name: `${stamp}At`,
      type: 'date',
      access: { create: () => false, update: () => false },
      admin: {
        date: { pickerAppearance: 'dayAndTime' },
        description: tr(`reservation:stays.${stamp}AtDescription`),
        position: 'sidebar',
        readOnly: true,
      },
      index: true,
    },
    {
      name: `${stamp}By`,
      type: 'relationship',
      relationTo: users,
      access: {
        create: () => false,
        read: readsBookingInternals,
        update: () => false,
      },
      admin: {
        description: tr(`reservation:stays.${stamp}ByDescription`),
        position: 'sidebar',
        readOnly: true,
      },
      custom: { excludeFromRecordsRegistry: true },
    },
  ])
