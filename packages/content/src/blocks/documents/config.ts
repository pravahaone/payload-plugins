import type { Block } from 'payload'

import { getSlug, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'

/**
 * Builds the documents block: files with a label and a date, such as an
 * annual report or a form to print. The file's name, type and size are
 * read from the upload; the label is what a reader sees.
 */
export const documentsBlock = (slugs: ContentSlugMap): Block => ({
  slug: 'documents',
  interfaceName: 'DocumentsBlock',
  labels: {
    plural: tr('content:blocks.documentLists'),
    singular: ({ t }) => t('general:documents'),
  },
  fields: [
    {
      name: 'heading',
      type: 'text',
      label: tr('content:blocks.documentsHeading'),
      localized: true,
    },
    {
      name: 'items',
      type: 'array',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'file',
          type: 'upload',
          relationTo: getSlug(slugs, 'media'),
          required: true,
        },
        {
          name: 'label',
          type: 'text',
          label: tr('content:blocks.documentLabel'),
          localized: true,
          required: true,
        },
        {
          name: 'date',
          type: 'date',
          admin: { date: { pickerAppearance: 'dayOnly' } },
          label: tr('content:blocks.documentDate'),
        },
      ],
      labels: {
        plural: ({ t }) => t('general:documents'),
        singular: ({ t }) => t('general:document'),
      },
      minRows: 1,
    },
  ],
})
