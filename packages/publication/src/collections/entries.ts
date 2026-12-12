import {
  BlockquoteFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  lexicalEditor,
  OrderedListFeature,
  UnorderedListFeature,
  UploadFeature,
} from '@payloadcms/richtext-lexical'
import type { CollectionConfig } from 'payload'

import {
  bylineFields,
  deriveSlug,
  refuseWhileItHasChildren,
  repathChildren,
  storePath,
} from '@pravahaone/payload-content'

import {
  accessField,
  canPublications,
  canPublicationsFieldLevel,
  readByAccess,
} from '../access'
import { copyAccess } from '../hooks/copy-access'
import {
  markPublicationStale,
  markPublicationStaleOnDelete,
  rememberStoredEntry,
} from '../hooks/entries'
import type { ResolvedPublicationOptions } from '../options'
import { ENTRIES_SLUG, PUBLICATIONS_SLUG, SERIES_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/**
 * The values of an entry's `provenance`: written here, or extracted from a
 * printed edition.
 */
export const PROVENANCE = [
  { label: tr('publication:entries.provenanceAuthored'), value: 'authored' },
  {
    label: tr('publication:entries.provenanceExtracted'),
    value: 'extracted',
  },
] as const

/**
 * The `publication-entries` collection: one piece of a publication, such as
 * an article, a chapter or a lesson. Entries nest to any depth through
 * Payload's hierarchy; `path`, the slug path within the publication and
 * unique in it, is what the reader's URL names. The `access` value is the
 * publication's, copied on every save, so an entry is read by its own.
 */
export const entries = ({
  byline,
  slugs,
}: ResolvedPublicationOptions): CollectionConfig => ({
  slug: ENTRIES_SLUG,
  // Siblings read in the order an editor drags them to in the list,
  // Payload's own, kept as a fractional index in `_order`.
  orderable: true,
  hierarchy: {
    parentFieldName: 'parent',
    slugField: 'slug',
  },
  access: {
    create: canPublications,
    delete: canPublications,
    read: readByAccess,
    // Not the read rule: an old version keeps the `access` value it was
    // saved with.
    readVersions: canPublications,
    update: canPublications,
  },
  admin: {
    defaultColumns: ['title', 'publication', 'path', '_status', 'updatedAt'],
    description: tr('publication:entries.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'title',
  },
  hooks: {
    beforeValidate: [deriveSlug],
    beforeChange: [
      rememberStoredEntry,
      copyAccess,
      storePath({
        collection: ENTRIES_SLUG,
        scope: 'publication',
        // A validation message is text, not a key: the panel, which alone
        // saves an entry, is in English.
        taken: 'Another entry of this publication already has this slug here.',
      }),
    ],
    afterChange: [
      repathChildren({ collection: ENTRIES_SLUG }),
      markPublicationStale,
    ],
    afterDelete: [markPublicationStaleOnDelete],
    beforeDelete: [refuseWhileItHasChildren(ENTRIES_SLUG)],
  },
  indexes: [{ fields: ['publication', 'path'], unique: true }],
  fields: [
    { name: 'title', type: 'text', required: true, localized: true },
    /*
      A text field, not Payload's `slug` field: that field keeps its value unique across the whole collection, and an
      entry's slug is unique only among the entries of its publication at
      the same place: every issue may open with `editorial`. `deriveSlug`
      fills it from the title and the path hook refuses a collision.
    */
    {
      name: 'slug',
      type: 'text',
      index: true,
      admin: {
        description: tr('publication:entries.slugDescription'),
        position: 'sidebar',
      },
    },
    {
      name: 'publication',
      type: 'relationship',
      relationTo: PUBLICATIONS_SLUG,
      required: true,
      index: true,
      admin: { position: 'sidebar' },
    },
    {
      name: 'path',
      type: 'text',
      index: true,
      admin: {
        description: tr('publication:entries.pathDescription'),
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: tr('publication:entries.tabEntry'),
          fields: [
            {
              name: 'standfirst',
              type: 'textarea',
              localized: true,
              admin: {
                description: tr('publication:entries.standfirstDescription'),
              },
            },
            {
              name: 'body',
              type: 'richText',
              localized: true,
              editor: lexicalEditor({
                features: ({ rootFeatures }) => [
                  ...rootFeatures,
                  HeadingFeature({ enabledHeadingSizes: ['h2', 'h3', 'h4'] }),
                  OrderedListFeature(),
                  UnorderedListFeature(),
                  BlockquoteFeature(),
                  HorizontalRuleFeature(),
                  UploadFeature(),
                ],
              }),
            },
          ],
        },
        {
          label: tr('publication:entries.tabAttribution'),
          fields: [
            // The names a reader sees, as `byline.entries` offers them;
            // `authors` says who may edit and is never shown.
            ...bylineFields({
              descriptions: {
                byline: tr('publication:entries.bylineDescription'),
                printedByline: tr('publication:printedBylineDescription'),
              },
              labels: {
                name: ({ t }) => t('general:name'),
                printedByline: tr('publication:printedByline'),
              },
              mode: byline.entries,
              relationTo: slugs.biographies,
            }),
            {
              name: 'authors',
              type: 'relationship',
              relationTo: slugs.users,
              hasMany: true,
              // Staff accounts, never in a visitor's answer.
              access: { read: canPublicationsFieldLevel },
              admin: {
                description: tr('publication:entries.authorsDescription'),
              },
            },
            {
              name: 'series',
              type: 'relationship',
              relationTo: SERIES_SLUG,
              admin: {
                description: tr('publication:entries.seriesDescription'),
              },
            },
            {
              name: 'part',
              type: 'number',
              admin: {
                condition: (data) => Boolean(data?.series),
                description: tr('publication:entries.partDescription'),
              },
            },
          ],
        },
        {
          label: tr('publication:entries.tabProvenance'),
          fields: [
            {
              name: 'provenance',
              type: 'select',
              required: true,
              defaultValue: 'authored',
              options: [...PROVENANCE],
            },
            {
              name: 'pageRange',
              type: 'text',
              admin: {
                condition: (data) => data?.provenance === 'extracted',
                description: tr('publication:entries.pageRangeDescription'),
              },
            },
          ],
        },
      ],
    },
    accessField({ copied: true }),
  ],
  versions: {
    drafts: true,
  },
})
