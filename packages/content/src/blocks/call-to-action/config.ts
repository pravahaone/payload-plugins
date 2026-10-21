import { HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import type { Block } from 'payload'

import { linkGroup } from '../../fields/link-group'
import { linkTargetsOf, type ContentSlugs } from '../../slugs'
import { tr } from '../../translations/labels'

/**
 * Builds the call-to-action block: a heading, text and up to two links,
 * whose targets are the collections `slugs` names.
 */
export const callToActionBlock = (slugs: ContentSlugs): Block => ({
  slug: 'cta',
  interfaceName: 'CallToActionBlock',
  fields: [
    {
      name: 'richText',
      type: 'richText',
      localized: true,
      editor: lexicalEditor({
        features: ({ rootFeatures }) => [
          ...rootFeatures,
          HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'] }),
        ],
      }),
      label: false,
    },
    linkGroup({
      appearances: ['default', 'outline'],
      overrides: {
        maxRows: 2,
      },
      relationTo: linkTargetsOf(slugs),
    }),
  ],
  labels: {
    plural: tr('content:blocks.callsToAction'),
    singular: tr('content:blocks.callToAction'),
  },
})
