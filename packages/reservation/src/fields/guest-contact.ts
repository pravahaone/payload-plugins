import type { Field } from 'payload'

import { phoneNumberField } from '@pravahaone/payload-fields/phone'

import { canFieldLevel } from '../access/predicates'
import { tr } from '../translations/labels'

/**
 * The `guestContact` field: whom a house's guests are told to contact, a person
 * or a shared mailbox with a name, an email address and a phone number. Given
 * in a stay's confirmation unless the stay names its own coordinator. Only
 * staff read it, since it is never shown on the app's pages.
 */
export const guestContactField = (defaultCountry: () => string): Field => ({
  name: 'guestContact',
  type: 'group',
  access: {
    read: canFieldLevel(
      'manageBookings',
      'coordinateStaysAt',
      'manageStaySetup',
      'manageLocations',
    ),
  },
  admin: {
    description: tr('reservation:stays.guestContactDescription'),
  },
  custom: { excludeFromRecordsRegistry: true },
  fields: [
    { name: 'name', type: 'text' },
    { name: 'email', type: 'email' },
    phoneNumberField({ defaultCountry, name: 'phone' }),
  ],
})
