import type { ArrayField, CollectionSlug } from 'payload'

import { tr } from '../translations/labels'

/**
 * The image gallery that products and variants share. At most one image is
 * primary, and none need be: with none marked, the store shows the first.
 */
export const productImagesField = (
  media: CollectionSlug,
  overrides: Partial<ArrayField> = {},
): ArrayField => ({
  name: 'images',
  type: 'array',
  labels: {
    singular: tr('store:images.image'),
    plural: tr('store:images.images'),
  },
  admin: {
    description: tr('store:images.description'),
  },
  fields: [
    {
      name: 'media',
      type: 'upload',
      relationTo: media,
      required: true,
    },
    {
      name: 'isPrimary',
      type: 'checkbox',
      defaultValue: false,
      label: tr('store:images.primary'),
      validate: (value, { data, req }) => {
        if (!value) return true

        const images =
          (data as Partial<{ images: { isPrimary?: boolean }[] }>)?.images || []
        return (
          images.filter((image) => image.isPrimary).length < 2 ||
          req.t('store:images.onePrimary' as never)
        )
      },
    },
  ],
  ...overrides,
})
