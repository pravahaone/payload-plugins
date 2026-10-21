import type { Block } from 'payload'

import { idOf } from '@pravahaone/shared'

import { slugOf, type ContentSlugs } from '../../slugs'

/** Builds the media block: one upload, from the app's upload collection. */
export const mediaBlock = (slugs: ContentSlugs): Block => ({
  slug: 'mediaBlock',
  interfaceName: 'MediaBlock',
  fields: [
    {
      name: 'media',
      type: 'upload',
      relationTo: slugOf(slugs, 'media'),
      required: true,
    },
  ],
  // Written in Markdown as `<mediaBlock media="…"/>`, the upload's id.
  jsx: {
    export: ({ fields }) => ({ props: { media: idOf(fields.media) } }),
    import: ({ props }) => ({ media: props.media }),
  },
})
