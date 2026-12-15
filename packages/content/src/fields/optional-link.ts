import type { CollectionSlug, Field, GroupField } from 'payload'
import { deepMergeWithSourceArrays } from 'payload/shared'

import { CONTENT_SLUGS, getLinkTargets } from '../slugs'
import { tr } from '../translations/labels'
import { ADDRESSED } from './addressed'

/**
 * Builds a link where nothing is `required`, for one that may be absent (a
 * mega menu's "Explore all", a top-level item that only opens a panel). It
 * keeps `link()`'s field and column names, whose `overrides` merge at the
 * group and cannot reach a nested `required`, so swapping one for the other
 * changes nullability, never a column.
 *
 * Payload's Postgres adapter drops `NOT NULL` beneath any field with an
 * `admin.condition`; optionality is stated by omitting `required`, never by a
 * decorative condition.
 */
export const optionalLink = (
  overrides: Partial<GroupField> = {},
  relationTo: CollectionSlug[] = getLinkTargets(CONTENT_SLUGS),
): Field => {
  const result: GroupField = {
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
              { label: tr('content:link.internal'), value: 'reference' },
              { label: ({ t }) => t('fields:customURL'), value: 'custom' },
            ],
          },
          {
            name: 'newTab',
            type: 'checkbox',
            admin: {
              style: { alignSelf: 'flex-end' },
              width: '50%',
            },
            label: ({ t }) => t('fields:openInNewTab'),
          },
        ],
      },
      {
        type: 'row',
        fields: [
          {
            name: 'reference',
            type: 'relationship',
            admin: {
              condition: (_, siblingData) => siblingData?.type === 'reference',
              width: '50%',
            },
            custom: ADDRESSED,
            label: tr('content:link.document'),
            relationTo,
          },
          {
            name: 'url',
            type: 'text',
            admin: {
              condition: (_, siblingData) => siblingData?.type === 'custom',
              width: '50%',
            },
            label: ({ t }) => t('fields:customURL'),
          },
        ],
      },
      {
        name: 'label',
        type: 'text',
        admin: {
          description: tr('content:link.optionalDescription'),
        },
        localized: true,
      },
    ],
  }

  return deepMergeWithSourceArrays(result, overrides)
}
