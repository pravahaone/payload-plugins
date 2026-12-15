import type { Block } from 'payload'

import { getId } from '@pravahaone/shared'

import { getSlug, type ContentSlugMap } from '../../slugs'

/** Builds the media block: one upload, from the app's upload collection. */
export const mediaBlock = (slugs: ContentSlugMap): Block => ({
  slug: 'mediaBlock',
  interfaceName: 'MediaBlock',
  fields: [
    {
      name: 'media',
      type: 'upload',
      relationTo: getSlug(slugs, 'media'),
      required: true,
    },
  ],
  // Written in Markdown as `<mediaBlock media="…"/>`, the upload's id.
  jsx: {
    export: ({ fields }) => ({ props: { media: getId(fields.media) } }),
    import: ({ props }) => ({ media: props.media }),
  },
})
