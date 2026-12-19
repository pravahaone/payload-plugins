import { HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import type { Block } from 'payload'

import { linkGroup } from '../../fields/link-group'
import { lowerTopHeading } from '../../fields/lower-top-heading'
import { getLinkTargets, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'

/**
 * Builds the call-to-action block: a heading, text and up to two links,
 * whose targets are the collections `slugs` names.
 */
export const callToActionBlock = (slugs: ContentSlugMap): Block => ({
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
          HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
        ],
      }),
      hooks: { afterRead: [lowerTopHeading] },
      label: false,
    },
    linkGroup({
      appearances: ['default', 'outline'],
      overrides: {
        maxRows: 2,
      },
      relationTo: getLinkTargets(slugs),
    }),
  ],
  labels: {
    plural: tr('content:blocks.callsToAction'),
    singular: tr('content:blocks.callToAction'),
  },
})
