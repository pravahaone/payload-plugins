import type { Field } from 'payload'

import { tr } from '../translations/labels'

/**
 * Field access that lets only the server write the value, from the terms in
 * force when the payment was started.
 */
const serverOnly = { create: () => false, update: () => false }

/**
 * The fields that record which terms of use the buyer accepted with the
 * order, and when. Empty when the app had no terms published. The
 * transaction carries them to the order.
 */
export const termsAcceptanceFields = (): Field[] => [
  {
    name: 'termsAcceptedVersion',
    type: 'text',
    access: serverOnly,
    admin: {
      description: tr('store:orders.termsAcceptedVersionDescription'),
      position: 'sidebar',
      readOnly: true,
    },
  },
  {
    name: 'termsAcceptedVersionId',
    type: 'text',
    access: serverOnly,
    admin: {
      description: tr('store:orders.termsAcceptedVersionIdDescription'),
      position: 'sidebar',
      readOnly: true,
    },
  },
  {
    name: 'termsAcceptedAt',
    type: 'date',
    access: serverOnly,
    admin: {
      date: { pickerAppearance: 'dayAndTime' },
      description: tr('store:orders.termsAcceptedAtDescription'),
      position: 'sidebar',
      readOnly: true,
    },
  },
]
