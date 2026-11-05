import type { Field } from 'payload'

import { tr } from '../translations/labels'

/**
 * The `freeStay` field: whether a stay costs nothing because its guest stays
 * without charge (`stayWithoutCharge`). Set by the request from the requester's
 * permission, never by hand, and readable with the stay so its coordinator sees
 * why there is no price.
 */
export const freeStayField = (): Field => ({
  name: 'freeStay',
  type: 'checkbox',
  defaultValue: false,
  access: { create: () => false, update: () => false },
  admin: {
    description: tr('reservation:stays.freeStayDescription'),
    position: 'sidebar',
    readOnly: true,
  },
})
