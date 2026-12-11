import type { CollectionSlug, Field } from 'payload'

import { canFieldLevel } from '../access/predicates'
import { tr } from '../translations/labels'

/**
 * The `checkInStaff` field: the staff who work an event's check-in desk, by
 * name. It narrows the holders of `checkInGuestsAt` at the event's location to
 * those named and grants nothing on its own; event coordinators and whoever
 * manages bookings work the desk whatever it says. Only staff read it, and it
 * is left out of the records registry, since it names staff rather than a
 * person the event is about.
 */
export const checkInStaffField = (users: CollectionSlug): Field => ({
  name: 'checkInStaff',
  type: 'relationship',
  relationTo: users,
  hasMany: true,
  access: {
    read: canFieldLevel(
      'manageBookings',
      'coordinateEventsAt',
      'checkInGuestsAt',
      'manageEvents',
    ),
  },
  label: tr('reservation:events.checkInStaffLabel'),
  admin: { description: tr('reservation:events.checkInStaffDescription') },
  custom: { excludeFromRecordsRegistry: true },
})
