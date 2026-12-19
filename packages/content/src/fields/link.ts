import type { CollectionSlug, Field, GroupField, OptionObject } from 'payload'
import { deepMergeWithSourceArrays } from 'payload/shared'

import { CONTENT_SLUGS, getLinkTargets } from '../slugs'
import { tr } from '../translations/labels'
import { ADDRESSED } from './addressed'

export type LinkAppearances = 'default' | 'outline'

const appearanceOptions: Record<LinkAppearances, OptionObject> = {
  default: {
    label: tr('content:link.appearanceDefault'),
    value: 'default',
  },
  outline: {
    label: tr('content:link.appearanceOutline'),
    value: 'outline',
  },
}

type LinkType = (options?: {
  appearances?: LinkAppearances[] | false
  enableLabel?: boolean
  enableSummary?: boolean
  overrides?: Partial<GroupField>
  /**
   * What the reference may point at before it is widened.
   * @default the pages and posts
   */
  relationTo?: CollectionSlug[]
}) => Field

export const link: LinkType = ({
  appearances,
  enableLabel = true,
  enableSummary = false,
  overrides = {},
  relationTo = getLinkTargets(CONTENT_SLUGS),
} = {}) => {
  const linkResult: GroupField = {
    name: 'link',
    type: 'group',
    admin: {
      hideGutter: true,
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'type',
            type: 'radio',
            admin: {
              layout: 'horizontal',
              width: '50%',
            },
            defaultValue: 'reference',
            options: [
              {
                label: tr('content:link.internal'),
                value: 'reference',
              },
              {
                label: ({ t }) => t('fields:customURL'),
                value: 'custom',
              },
            ],
          },
          {
            name: 'newTab',
            type: 'checkbox',
            admin: {
              style: {
                alignSelf: 'flex-end',
              },
              width: '50%',
            },
            label: ({ t }) => t('fields:openInNewTab'),
          },
        ],
      },
    ],
  }

  const linkTypes: Field[] = [
    {
      name: 'reference',
      type: 'relationship',
      admin: {
        condition: (_, siblingData) => siblingData?.type === 'reference',
      },
      custom: ADDRESSED,
      label: tr('content:link.document'),
      // Widened to every collection with an address once every plugin has run.
      relationTo,
      required: true,
    },
    {
      name: 'url',
      type: 'text',
      admin: {
        condition: (_, siblingData) => siblingData?.type === 'custom',
      },
      label: ({ t }) => t('fields:customURL'),
      required: true,
    },
  ]

  if (enableLabel) {
    linkResult.fields.push({
      type: 'row',
      fields: [
        ...linkTypes.map(
          (linkType) =>
            ({
              ...linkType,
              admin: { ...linkType.admin, width: '50%' },
            }) as Field,
        ),
        {
          name: 'label',
          type: 'text',
          admin: {
            width: '50%',
          },
          label: tr('content:link.label'),
          localized: true,
          required: true,
        },
      ],
    })
  } else {
    linkResult.fields = [...linkResult.fields, ...linkTypes]
  }

  if (enableSummary) {
    linkResult.fields.push({
      name: 'summary',
      type: 'textarea',
      admin: {
        width: '100%',
        description: tr('content:link.titleDescription'),
      },
      localized: true,
    })
  }

  if (appearances !== false) {
    let appearanceOptionsToUse = [
      appearanceOptions.default,
      appearanceOptions.outline,
    ]

    if (appearances) {
      appearanceOptionsToUse = appearances.map(
        (appearance) => appearanceOptions[appearance],
      )
    }

    linkResult.fields.push({
      name: 'appearance',
      type: 'select',
      admin: {
        description: tr('content:link.appearanceDescription'),
      },
      defaultValue: 'default',
      options: appearanceOptionsToUse,
    })
  }

  return deepMergeWithSourceArrays(linkResult, overrides)
}
