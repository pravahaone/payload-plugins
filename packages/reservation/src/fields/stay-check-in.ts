import type { CollectionSlug, Field } from 'payload'

import { canReadBookingInternals } from '../access/predicates'
import { tr } from '../translations/labels'

/**
 * The `checkedInAt`, `checkedInBy`, `checkedOutAt` and `checkedOutBy` fields:
 * when a stay's guest arrived and left, and who recorded it. Set by the house's
 * check-in desk, and on departure by whatever completes the stay
 * (`setCheckOut`); read-only everywhere. Only staff read who recorded it.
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
        read: canReadBookingInternals,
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
