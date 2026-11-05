import type { CollectionSlug, Field } from 'payload'

import { readsBookingInternals } from '../access/predicates'
import { tr } from '../translations/labels'

/**
 * The occupant of a booking staff arrange for a visiting guest: no account, no sign-in, the person an attribute of the
 * booking. Name and how to reach them, entered by staff and looked up
 * nowhere; the language their one confirmation is sent in; and staff's
 * own notes. Exactly one of this group and `customer` is set. For stays
 * the plugin's own `guest` group (name, email, phone) is extended with
 * these rows; a registration carries the whole group.
 */
export const HOSTED_GUEST_ROWS: Field[] = [
  {
    name: 'honorific',
    type: 'text',
    maxLength: 40,
    admin: { description: tr('reservation:hostedGuest.honorificDescription') },
  },
  {
    name: 'address',
    type: 'textarea',
    admin: {
      description: tr('reservation:hostedGuest.addressDescription'),
    },
  },
  {
    name: 'locale',
    type: 'text',
    maxLength: 10,
    admin: {
      description: tr('reservation:hostedGuest.localeDescription'),
    },
  },
  {
    name: 'notes',
    type: 'textarea',
    access: { read: readsBookingInternals },
    admin: { description: tr('reservation:hostedGuest.notesDescription') },
  },
]

/** The whole hosted-guest group, for a collection that has no guest group of its own. */
export const hostedGuestField = (): Field => ({
  name: 'guest',
  type: 'group',
  admin: {
    description: tr('reservation:hostedGuest.groupDescription'),
  },
  fields: [
    { name: 'name', type: 'text', maxLength: 200 },
    { name: 'email', type: 'email' },
    { name: 'phone', type: 'text', maxLength: 50 },
    ...HOSTED_GUEST_ROWS,
  ],
})

/** Who made the booking: the member for their own, the staff member for a hosted one. */
export const bookedByField = (users: CollectionSlug): Field => ({
  name: 'bookedBy',
  type: 'relationship',
  relationTo: users,
  index: true,
  access: { read: readsBookingInternals, update: () => false },
  admin: {
    description: tr('reservation:hostedGuest.bookedByDescription'),
    readOnly: true,
  },
  // Who acted, not who the booking is about: excluded from the records registry.
  custom: { excludeFromRecordsRegistry: true },
})
