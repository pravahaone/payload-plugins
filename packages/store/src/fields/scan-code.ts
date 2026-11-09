import type { Field, FieldHook } from 'payload'

import { tr } from '../translations/labels'
import { scanCodeFormatOptions } from './options'

/**
 * Stores a cleared code as unset: a unique text column treats `''` as a value
 * that collides, where NULL never does, and most items have no code.
 */
const emptyScanCodeToUndefined: FieldHook = ({ value }) =>
  value === '' ? undefined : value

/**
 * One scannable code per product or variant, separate from the
 * identifiers array: a barcode encodes exactly one string, and guessing
 * which identifier to draw would be wrong as often as right. Staff copy
 * whichever value should scan, or leave it blank. The preview field draws
 * it in the admin so a label can be printed from the browser.
 */
export const scanCodeFields = (): Field[] => [
  {
    type: 'row',
    fields: [
      {
        name: 'scanCode',
        type: 'text',
        unique: true,
        index: true,
        admin: {
          width: '50%',
          description: tr('store:scanCode.valueDescription'),
        },
        hooks: {
          beforeValidate: [emptyScanCodeToUndefined],
        },
      },
      {
        name: 'scanCodeFormat',
        type: 'select',
        defaultValue: 'qr',
        options: scanCodeFormatOptions(),
        admin: {
          width: '50%',
        },
      },
    ],
  },
  {
    name: 'scanCodePreview',
    type: 'ui',
    admin: {
      components: {
        Field: '@pravahaone/payload-store/client#ScanCodePreview',
      },
    },
  },
]
