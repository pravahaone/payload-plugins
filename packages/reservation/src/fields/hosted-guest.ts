import type { CollectionSlug, Field } from 'payload'

import { addressFields } from '@pravahaone/payload-fields/address'
import { phoneNumberField } from '@pravahaone/payload-fields/phone'

import { canReadBookingInternals } from '../access/predicates'
import { tr } from '../translations/labels'

/**
 * The fields a hosted guest adds to a booking's `guest` group: a hosted guest
 * is a visitor staff book for, with no account, entered by staff. The fields
 * are the honorific, the postal address in parts (`addressFields`) starting in
 * `defaultCountry`, the language of their confirmation, and staff notes.
 * Exactly one of the group and `customer` is set. A stay extends the `guest`
 * group of `payload-reserve` with them; a registration has the whole group
 * ({@link hostedGuestField}).
 */
export const hostedGuestRows = (defaultCountry: () => string): Field[] => [
  {
    name: 'honorific',
    type: 'text',
    maxLength: 40,
    admin: { description: tr('reservation:hostedGuest.honorificDescription') },
  },
  {
    name: 'address',
    type: 'group',
    admin: {
      description: tr('reservation:hostedGuest.addressDescription'),
    },
    fields: [{ type: 'row', fields: addressFields({ defaultCountry }) }],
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
    access: { read: canReadBookingInternals },
    admin: { description: tr('reservation:hostedGuest.notesDescription') },
  },
]

/**
 * The whole `guest` group of a hosted guest, for a collection that has no guest
 * group of its own. The phone is stored in E.164 form, read in `defaultCountry`
 * where it has no `+`.
 */
export const hostedGuestField = (defaultCountry: () => string): Field => ({
  name: 'guest',
  type: 'group',
  admin: {
    description: tr('reservation:hostedGuest.groupDescription'),
  },
  fields: [
    { name: 'name', type: 'text', maxLength: 200 },
    {
      name: 'email',
      type: 'email',
      admin: { description: tr('reservation:hostedGuest.emailDescription') },
    },
    phoneNumberField({ defaultCountry, name: 'phone' }),
    ...hostedGuestRows(defaultCountry),
  ],
})

/**
 * The `bookedBy` field: who made the booking, the member for their own and the
 * staff member for a hosted one. Set from the acting user (`setBookedBy`); a
 * request sets nobody, and only the plugin's own writes copy it.
 */
export const bookedByField = (users: CollectionSlug): Field => ({
  name: 'bookedBy',
  type: 'relationship',
  relationTo: users,
  index: true,
  access: {
    create: () => false,
    read: canReadBookingInternals,
    update: () => false,
  },
  admin: {
    description: tr('reservation:hostedGuest.bookedByDescription'),
    readOnly: true,
  },
  // Who acted, not who the booking is about.
  custom: { excludeFromRecordsRegistry: true },
})
