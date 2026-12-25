import {
  BlockquoteFeature,
  BlocksFeature,
  ChecklistFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  InlineCodeFeature,
  lexicalEditor,
  OrderedListFeature,
  UnorderedListFeature,
  UploadFeature,
} from '@payloadcms/richtext-lexical'
import type { Block, Field } from 'payload'

import { link } from '../../fields/link'
import { getLinkTargets, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'
import { footnoteBlock } from '../footnote/config'

const columnFields = (slugs: ContentSlugMap, footnotes: boolean): Field[] => [
  {
    name: 'size',
    type: 'select',
    defaultValue: 'oneThird',
    options: [
      {
        label: tr('content:widths.oneQuarter'),
        value: 'oneQuarter',
      },
      {
        label: tr('content:widths.oneThird'),
        value: 'oneThird',
      },
      {
        label: tr('content:widths.half'),
        value: 'half',
      },
      {
        label: tr('content:widths.twoThirds'),
        value: 'twoThirds',
      },
      {
        label: tr('content:widths.threeQuarters'),
        value: 'threeQuarters',
      },
      {
        label: tr('content:widths.full'),
        value: 'full',
      },
    ],
  },
  {
    name: 'richText',
    type: 'richText',
    localized: true,
    editor: lexicalEditor({
      features: ({ rootFeatures }) => [
        ...rootFeatures,
        HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
        OrderedListFeature(),
        UnorderedListFeature(),
        ChecklistFeature(),
        BlockquoteFeature(),
        InlineCodeFeature(),
        HorizontalRuleFeature(),
        UploadFeature(),
        ...(footnotes
          ? [BlocksFeature({ inlineBlocks: [footnoteBlock] })]
          : []),
      ],
    }),
    label: false,
  },
  {
    name: 'enableLink',
    type: 'checkbox',
  },
  link({
    overrides: {
      admin: {
        condition: (_data, siblingData) => Boolean(siblingData?.enableLink),
      },
    },
    relationTo: getLinkTargets(slugs),
  }),
]

/**
 * Builds the content block: columns of rich text, each with an optional
 * link, whose targets are the collections `slugs` names. The text takes
 * footnotes where `footnotes` is true.
 */
export const contentBlock = (
  slugs: ContentSlugMap,
  footnotes = false,
): Block => ({
  slug: 'content',
  interfaceName: 'ContentBlock',
  fields: [
    {
      name: 'columns',
      type: 'array',
      admin: {
        initCollapsed: true,
      },
      fields: columnFields(slugs, footnotes),
    },
  ],
})
