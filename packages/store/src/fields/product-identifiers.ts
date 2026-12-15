import type { ArrayField } from 'payload'

import { tr } from '../translations/labels'
import { getIdentifierTypeOptions } from './options'

export { IDENTIFIER_TYPE_OPTIONS } from '../lib/identifiers'

/**
 * External identifiers as a typed array rather than fixed fields: an item
 * can carry more than one (a book has an ISBN and a UPC) and the set of
 * schemes is not closed. Shared by products and variants, since an
 * edition can carry an ISBN of its own.
 */
export const productIdentifiersField = (
  overrides: Partial<ArrayField> = {},
): ArrayField => ({
  name: 'identifiers',
  type: 'array',
  labels: {
    singular: tr('store:identifiers.identifier'),
    plural: tr('store:identifiers.identifiers'),
  },
  admin: {
    description: tr('store:identifiers.description'),
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'type',
          type: 'select',
          required: true,
          defaultValue: 'isbn',
          options: getIdentifierTypeOptions(),
          admin: {
            width: '30%',
          },
        },
        {
          name: 'label',
          type: 'text',
          admin: {
            width: '30%',
            condition: (_data, siblingData) => siblingData?.type === 'other',
            description: tr('store:identifiers.labelDescription'),
          },
        },
        {
          name: 'value',
          type: 'text',
          required: true,
          admin: {
            width: '40%',
          },
        },
      ],
    },
  ],
  ...overrides,
})
