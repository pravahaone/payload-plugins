import { HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import type { Field } from 'payload'

import { linkGroup } from '../fields/link-group'
import { getLinkTargets, getSlug, type ContentSlugMap } from '../slugs'
import { tr } from '../translations/labels'

/**
 * Builds the page hero group: a type, rich text, up to two links for every
 * type but the low impact one, and for the high- and medium-impact types a
 * background (image or video) with an optional poster, from the upload
 * collection `slugs` names.
 */
export const hero = (slugs: ContentSlugMap): Field => ({
  name: 'hero',
  type: 'group',
  fields: [
    {
      name: 'type',
      type: 'select',
      defaultValue: 'lowImpact',
      label: tr('content:hero.type'),
      options: [
        {
          label: ({ t }) => t('general:none'),
          value: 'none',
        },
        {
          label: tr('content:hero.highImpact'),
          value: 'highImpact',
        },
        {
          label: tr('content:hero.mediumImpact'),
          value: 'mediumImpact',
        },
        {
          label: tr('content:hero.lowImpact'),
          value: 'lowImpact',
        },
      ],
      required: true,
    },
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
      overrides: {
        admin: {
          // The low impact hero draws no links, so the panel offers none
          // there. Links a page already holds are kept, and are offered
          // again when its hero changes type.
          condition: (_, { type } = {}) => type !== 'lowImpact',
        },
        maxRows: 2,
      },
      relationTo: getLinkTargets(slugs),
    }),
    {
      name: 'media',
      type: 'upload',
      admin: {
        condition: (_, { type } = {}) =>
          ['highImpact', 'mediumImpact'].includes(type),
        description: tr('content:hero.mediaDescription'),
      },
      relationTo: getSlug(slugs, 'media'),
      required: true,
    },
    {
      // A video hero's first frame, its whole picture under
      // `prefers-reduced-motion`, and the image its text's contrast is set
      // by. Optional: a condition sees `media` as an id, not as a video.
      name: 'posterImage',
      type: 'upload',
      admin: {
        // The `Description` slot adds the generate button and leaves
        // Payload's picker whole, so an author can still choose by hand.
        components: {
          Description:
            '@pravahaone/payload-content/client#GeneratePosterButton',
        },
        condition: (_, { type } = {}) =>
          ['highImpact', 'mediumImpact'].includes(type),
        description: tr('content:hero.posterDescription'),
      },
      relationTo: getSlug(slugs, 'media'),
    },
  ],
  label: false,
})
