import type { Block, CollectionSlug, TextareaFieldValidation } from 'payload'

import { tr } from '../../translations/labels'

/** Returns whether the block quotes a record rather than a typed saying. */
const picked = (siblingData: unknown): boolean =>
  Boolean((siblingData as { quote?: unknown } | undefined)?.quote)

/** Returns whether the block's saying is typed in it: no record is picked. */
const typed = (_: unknown, siblingData: unknown): boolean =>
  !picked(siblingData)

/**
 * Builds the quote block: a saying, who said it, and where it comes from.
 * Either a checked quote from the records, with its original and its
 * source, or a saying typed in place, whose person is a biography where
 * there is one, so the name links to it. `attribution` is for a source
 * that is not a person or has no record, such as a report, and stands
 * beside the person where both are given. `biographies` and `quotes` are
 * the records' collection slugs.
 */
export const quoteBlock = (
  biographies: CollectionSlug,
  quotes: CollectionSlug,
): Block => ({
  slug: 'quote',
  interfaceName: 'QuoteBlock',
  labels: {
    plural: tr('content:blocks.quotes'),
    singular: tr('content:blocks.quote'),
  },
  fields: [
    {
      name: 'quote',
      type: 'relationship',
      admin: { description: tr('content:blocks.quoteRecordDescription') },
      label: tr('content:blocks.quoteRecord'),
      relationTo: quotes,
    },
    {
      name: 'text',
      type: 'textarea',
      admin: { condition: typed, rows: 4 },
      label: tr('content:blocks.quoteText'),
      localized: true,
      validate: ((value, { req, siblingData }) =>
        Boolean(value) ||
        picked(siblingData) ||
        req.t('validation:required')) satisfies TextareaFieldValidation,
    },
    {
      type: 'row',
      fields: [
        {
          name: 'source',
          type: 'relationship',
          admin: {
            condition: typed,
            description: tr('content:blocks.quoteSourceDescription'),
            width: '50%',
          },
          label: tr('content:blocks.quoteSource'),
          relationTo: biographies,
        },
        {
          name: 'attribution',
          type: 'text',
          admin: {
            condition: typed,
            description: tr('content:blocks.quoteAttributionDescription'),
            width: '50%',
          },
          label: tr('content:blocks.quoteAttribution'),
          localized: true,
        },
      ],
    },
    {
      name: 'cite',
      type: 'text',
      admin: {
        condition: typed,
        description: tr('content:blocks.quoteCiteDescription'),
      },
      label: tr('content:blocks.quoteCite'),
    },
  ],
})
