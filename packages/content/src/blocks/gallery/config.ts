import type { Block } from 'payload'

import { getSlug, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'

/**
 * Builds the gallery block: a few pictures picked by hand. For many
 * pictures, use the listing block's gallery view over a collection.
 */
export const galleryBlock = (slugs: ContentSlugMap): Block => ({
  slug: 'gallery',
  interfaceName: 'GalleryBlock',
  labels: {
    plural: tr('content:blocks.galleries'),
    singular: tr('content:blocks.gallery'),
  },
  fields: [
    {
      name: 'pictures',
      type: 'array',
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'image',
          type: 'upload',
          relationTo: getSlug(slugs, 'media'),
          required: true,
        },
        {
          name: 'caption',
          type: 'text',
          admin: {
            description: tr('content:blocks.galleryCaptionDescription'),
          },
          label: tr('content:blocks.galleryCaption'),
          localized: true,
        },
      ],
      labels: {
        plural: tr('content:blocks.galleryPictures'),
        singular: tr('content:blocks.galleryPicture'),
      },
      maxRows: 12,
      minRows: 1,
    },
    {
      name: 'columns',
      type: 'select',
      admin: { description: tr('content:blocks.galleryColumnsDescription') },
      defaultValue: '3',
      label: ({ t }) => t('general:columns'),
      options: [
        { label: '2', value: '2' },
        { label: '3', value: '3' },
        { label: '4', value: '4' },
      ],
    },
  ],
})
