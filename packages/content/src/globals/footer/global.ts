import {
  BlockquoteFeature,
  BlocksFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  lexicalEditor,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'
import type { BlockSlug, Field, GlobalConfig, Tab } from 'payload'

import { anyone, canManageHeaderAndFooter } from '../../access'
import { link } from '../../fields/link'
import { social } from '../../fields/social'
import { getLinkTargets, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'
import { revalidateGlobal } from '../revalidate-global'

/**
 * What the footer global is built from: the blocks a column's rich text
 * may embed (the `footer` set), and the slugs it answers to and links to.
 */
export type FooterOptions = { blocks: BlockSlug[]; slugMap: ContentSlugMap }

const columnFields = (blocks: BlockSlug[]): Field[] => [
  {
    name: 'size',
    type: 'select',
    defaultValue: 'oneQuarter',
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
    label: false,
    localized: true,
    editor: lexicalEditor({
      features: ({ rootFeatures }) => [
        ...rootFeatures,
        HeadingFeature({
          enabledHeadingSizes: ['h3', 'h4'],
        }),
        UnorderedListFeature(),
        BlockquoteFeature(),
        HorizontalRuleFeature(),
        // Read when Payload builds the editor, after the last plugin: the
        // set is complete by then, and an empty one adds no feature.
        ...(blocks.length ? [BlocksFeature({ blocks })] : []),
      ],
    }),
  },
]

const contentTab = (blocks: BlockSlug[]): Tab => ({
  label: tr('content:tabs.content'),
  fields: [
    {
      name: 'contentColumns',
      type: 'array',
      admin: {
        initCollapsed: true,
      },
      fields: columnFields(blocks),
      maxRows: 4,
    },
  ],
})

const navigationTab = (slugs: ContentSlugMap): Tab => ({
  label: tr('content:footer.navigation'),
  fields: [
    {
      name: 'navigationGroups',
      type: 'array',
      fields: [
        {
          name: 'label',
          type: 'text',
          localized: true,
          required: true,
        },
        {
          name: 'navigationLinks',
          type: 'array',
          fields: [
            link({
              appearances: false,
              relationTo: getLinkTargets(slugs),
            }),
          ],
          maxRows: 6,
          admin: {
            initCollapsed: true,
            components: {
              RowLabel:
                '@pravahaone/payload-content/client#NavigationLinksLabel',
            },
          },
        },
      ],
      maxRows: 3,
      admin: {
        initCollapsed: true,
        components: {
          RowLabel: '@pravahaone/payload-content/client#NavigationGroupsLabel',
        },
      },
    },
  ],
})

const utilityTab = (slugs: ContentSlugMap): Tab => ({
  label: tr('content:footer.utility'),
  fields: [
    {
      name: 'utilityLinks',
      type: 'array',
      fields: [link({ appearances: false, relationTo: getLinkTargets(slugs) })],
      maxRows: 4,
      admin: {
        initCollapsed: true,
        components: {
          RowLabel: '@pravahaone/payload-content/client#UtilityLinksLabel',
        },
      },
    },
  ],
})

const socialTab: Tab = {
  label: tr('content:footer.social'),
  fields: [
    {
      name: 'socialLinks',
      type: 'array',
      fields: [social()],
      maxRows: 6,
      admin: {
        initCollapsed: true,
        components: {
          RowLabel: '@pravahaone/payload-content/client#SocialLinksLabel',
        },
      },
    },
  ],
}

export const createFooterGlobal = ({
  blocks,
  slugMap: slugs,
}: FooterOptions): GlobalConfig => ({
  slug: slugs.footer,
  access: {
    read: anyone,
    // Payload gives an unstated global `update` to anyone signed in.
    update: canManageHeaderAndFooter,
  },
  fields: [
    {
      type: 'tabs',
      tabs: [
        contentTab(blocks),
        navigationTab(slugs),
        utilityTab(slugs),
        socialTab,
      ],
    },
  ],
  hooks: {
    afterChange: [revalidateGlobal],
  },
  versions: false,
})
