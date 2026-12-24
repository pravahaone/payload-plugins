import { HeadingFeature, lexicalEditor } from '@payloadcms/richtext-lexical'
import type { Block, Field } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { tr } from '../../translations/labels'
import { LISTING_VIEWS, type ListingView } from './registry'
import { REGISTRY_SELECT, type RegistrySelectProps } from './select'
import {
  validateListingLimit,
  validateThisMonthFilter,
  validateListingVariant,
  viewOfferedTo,
} from './validate'

/** The values of `populateBy`: where a listing's items come from. */
const LISTING_POPULATE_BY = ['collection', 'selection', 'children'] as const

/** How items are ordered; `default` is the registration's own order. */
const LISTING_SORTS = ['default', 'newest', 'oldest', 'title'] as const

/** The block's slug: one word for every view it draws, a map too. */
const LISTING_SLUG = 'listing'

/**
 * Builds the listing block, which shows items of any collection. An editor
 * picks what (a registered collection with filters, a hand-picked
 * selection, or the children of this page), the view, and its variant.
 * What is offered comes from the listable registry once every plugin has
 * run (`completeListing`). The three registry-fed fields are stored as
 * text, since a `select` is a Postgres enum an app would have to migrate
 * to extend.
 *
 * A new block per config, since that config's registrations fill its fields.
 */
export const listingBlock = (): Block => ({
  slug: LISTING_SLUG,
  interfaceName: 'ListingBlock',
  labels: {
    plural: tr('content:listing.blocks'),
    singular: tr('content:listing.block'),
  },
  fields: [
    {
      name: 'introContent',
      type: 'richText',
      label: tr('content:listing.intro'),
      localized: true,
      editor: lexicalEditor({
        features: ({ rootFeatures }) => [
          ...rootFeatures,
          HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
        ],
      }),
    },
    {
      name: 'populateBy',
      type: 'radio',
      admin: { layout: 'horizontal' },
      defaultValue: 'collection',
      label: tr('content:listing.populateBy'),
      options: LISTING_POPULATE_BY.map((value) => ({
        label: tr(`content:listing.populateByOptions.${value}`),
        value,
      })),
    },
    {
      type: 'row',
      fields: [
        {
          // Payload's word for a collection's slug, as in the Local API.
          name: 'collection',
          type: 'text',
          admin: {
            components: {
              Field: {
                clientProps: {
                  options: { '': [] },
                } satisfies RegistrySelectProps,
                path: REGISTRY_SELECT,
              },
            },
            condition: (_, siblingData) =>
              siblingData?.populateBy === 'collection',
            width: '50%',
          },
          label: ({ t }) => t('general:collection'),
          validate: viewOfferedTo.collection,
        },
        {
          name: 'sort',
          type: 'select',
          admin: {
            condition: (_, siblingData) =>
              siblingData?.populateBy !== 'selection',
            width: '50%',
          },
          defaultValue: 'default',
          label: tr('content:listing.sort'),
          options: LISTING_SORTS.map((value) => ({
            label: tr(`content:listing.sorts.${value}`),
            value,
          })),
        },
      ],
    },
    {
      name: 'filters',
      type: 'group',
      admin: {
        condition: (_, siblingData) => siblingData?.populateBy === 'collection',
        hideGutter: true,
      },
      label: false,
      // One group per registered collection, added by `completeListing`.
      fields: [],
    },
    {
      name: 'window',
      type: 'group',
      admin: {
        condition: (_, siblingData) => siblingData?.populateBy === 'collection',
        hideGutter: true,
      },
      label: false,
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'from',
              type: 'date',
              admin: { width: '50%' },
              label: tr('content:listing.from'),
            },
            {
              name: 'until',
              type: 'date',
              admin: { width: '50%' },
              label: tr('content:listing.until'),
            },
          ],
        },
        {
          name: 'thisMonth',
          type: 'checkbox',
          admin: { description: tr('content:listing.thisMonthDescription') },
          label: tr('content:listing.thisMonth'),
          validate: validateThisMonthFilter,
        },
      ],
    },
    {
      name: 'selectedDocs',
      type: 'relationship',
      admin: {
        condition: (_, siblingData) => siblingData?.populateBy === 'selection',
        description: tr('content:listing.selectedDocsDescription'),
      },
      hasMany: true,
      label: tr('content:listing.selectedDocs'),
      // Every listable collection, added by `completeListing`.
      relationTo: [],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'view',
          type: 'text',
          admin: {
            components: {
              Field: {
                clientProps: {
                  dependsOn: ['populateBy', 'collection'],
                  options: { '': [] },
                } satisfies RegistrySelectProps,
                path: REGISTRY_SELECT,
              },
            },
            width: '33%',
          },
          defaultValue: 'cards' satisfies ListingView,
          label: tr('content:listing.view'),
          required: true,
          validate: viewOfferedTo.view,
        },
        {
          name: 'variant',
          type: 'text',
          admin: {
            components: {
              Field: {
                clientProps: {
                  dependsOn: ['view'],
                  options: { '': [] },
                } satisfies RegistrySelectProps,
                path: REGISTRY_SELECT,
              },
            },
            description: tr('content:listing.variantDescription'),
            width: '33%',
          },
          label: tr('content:listing.variant'),
          validate: validateListingVariant,
        },
        {
          name: 'limit',
          type: 'number',
          admin: {
            // A selection shows every document chosen, as the editor chose.
            condition: (_, siblingData) =>
              siblingData?.populateBy !== 'selection',
            step: 1,
            width: '33%',
          },
          defaultValue: 6,
          label: tr('content:listing.limit'),
          min: 1,
          validate: validateListingLimit,
        },
      ],
    },
  ],
})

/** Returns the field of the block at `name`, however deep in its rows. */
export const findField = <T extends Field>(
  fields: Field[],
  name: string,
): T | undefined => {
  for (const field of fields) {
    if (fieldAffectsData(field) && field.name === name) return field as T
    if (field.type === 'row' || field.type === 'collapsible') {
      const found = findField<T>(field.fields, name)
      if (found) return found
    }
  }
  return undefined
}

/** The views in the order the panel offers them. */
export const VIEW_NAMES = Object.keys(LISTING_VIEWS) as ListingView[]
