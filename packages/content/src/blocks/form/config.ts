import { HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import type { Block } from 'payload'

import { lowerTopHeading } from '../../fields/lower-top-heading'
import { getSlug, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'

/** Builds the form block: one of the form builder's forms, under `slugs`. */
export const formBlock = (slugs: ContentSlugMap): Block => ({
  slug: 'formBlock',
  interfaceName: 'FormBlock',
  fields: [
    {
      name: 'form',
      type: 'relationship',
      relationTo: getSlug(slugs, 'forms'),
      required: true,
    },
    {
      name: 'enableIntro',
      type: 'checkbox',
      label: tr('content:blocks.formEnableIntro'),
    },
    {
      name: 'introContent',
      type: 'richText',
      admin: {
        condition: (_, { enableIntro }) => Boolean(enableIntro),
      },
      localized: true,
      editor: lexicalEditor({
        features: ({ rootFeatures }) => [
          ...rootFeatures,
          HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
        ],
      }),
      hooks: { afterRead: [lowerTopHeading] },
      label: tr('content:blocks.formIntro'),
    },
  ],
  // oxlint-disable-next-line typescript/no-deprecated -- `interfaceName` would rename the block's generated type too
  graphQL: {
    singularName: 'FormBlock',
  },
  labels: {
    plural: tr('content:blocks.forms'),
    singular: tr('content:blocks.form'),
  },
})
