import type { CollectionConfig, TextFieldSingleValidation } from 'payload'

import { bylineFields, metaTab } from '@pravahaone/payload-content'
import {
  REGISTRY_SELECT,
  type RegistrySelectProps,
} from '@pravahaone/payload-content/registries'
import { slugifyValue } from '@pravahaone/shared/payload'

import {
  accessField,
  canManagePublications,
  canManagePublicationsField,
  canReadPublications,
} from '../access'
import {
  syncAccessToEntries,
  queueEpubOnPublish,
  assertCanDeletePublication,
  getPublicationAccessBeforeChange,
} from '../hooks/publications'
import { PAGE_SEGMENT, SERIES_SEGMENT } from '../lib/paths'
import type { ResolvedPublicationOptions } from '../options'
import { FILES_SLUG, PUBLICATIONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'
import { findPublicationKind, type PublicationKind } from './kinds'

const kindOffered =
  (kinds: readonly PublicationKind[]): TextFieldSingleValidation =>
  (value, { req }) =>
    findPublicationKind(kinds, value)
      ? true
      : req.t(
          'publication:kindUnknown' as never,
          { kind: String(value) } as never,
        )

/**
 * Refuses the slugs `series` and `page`, which the reader's paths
 * `<basePath>/series/<slug>` and `<basePath>/page/<n>` use.
 */
const validateSeriesSlug: TextFieldSingleValidation = (value, { req }) =>
  value === SERIES_SEGMENT || value === PAGE_SEGMENT
    ? req.t('publication:slugReserved' as never, { slug: value } as never)
    : true

/**
 * The `publications` collection: an issue of a periodical, or a publication
 * of a kind the app names, with its cover, summary and download, and the
 * `access` value that decides who may read it and its entries. Its ePub is
 * generated when it is published and again when a published entry changes;
 * in between, the download is withheld.
 */
export const createPublicationsCollection = ({
  byline,
  kinds,
  slugMap: slugs,
}: ResolvedPublicationOptions): CollectionConfig => ({
  slug: PUBLICATIONS_SLUG,
  access: {
    create: canManagePublications,
    delete: canManagePublications,
    read: canReadPublications,
    // Not the read rule: an old version keeps the `access` value it was
    // saved with.
    readVersions: canManagePublications,
    update: canManagePublications,
  },
  admin: {
    defaultColumns: [
      'title',
      'kind',
      'volume',
      'access',
      '_status',
      'updatedAt',
    ],
    description: tr('publication:publications.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'title',
  },
  hooks: {
    afterChange: [syncAccessToEntries, queueEpubOnPublish],
    beforeChange: [getPublicationAccessBeforeChange],
    beforeDelete: [assertCanDeletePublication],
  },
  fields: [
    { name: 'title', type: 'text', required: true, localized: true },
    {
      name: 'slug',
      type: 'slug',
      slugify: slugifyValue,
      useAsSlug: 'title',
      validate: validateSeriesSlug,
    },
    // The publication's kind, from the `kinds` option, stored as text so
    // the list may change without a migration.
    {
      name: 'kind',
      type: 'text',
      required: true,
      defaultValue: kinds[0]!.value,
      validate: kindOffered(kinds),
      admin: {
        components: {
          Field: {
            clientProps: {
              options: {
                '': kinds.map(({ label, value }) => ({
                  label: label.startsWith('publication:')
                    ? { key: label }
                    : label,
                  value,
                })),
              },
            } satisfies RegistrySelectProps,
            path: REGISTRY_SELECT,
          },
        },
        position: 'sidebar',
      },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: tr('publication:publications.tabPublication'),
          fields: [
            {
              name: 'cover',
              type: 'upload',
              relationTo: slugs.media,
              admin: {
                description: tr('publication:publications.coverDescription'),
              },
            },
            {
              name: 'summary',
              type: 'richText',
              localized: true,
              admin: {
                description: tr('publication:publications.summaryDescription'),
              },
            },
            {
              type: 'row',
              fields: [
                {
                  name: 'volume',
                  type: 'text',
                  admin: {
                    description: tr(
                      'publication:publications.volumeDescription',
                    ),
                  },
                },
                {
                  name: 'edition',
                  type: 'text',
                  localized: true,
                  admin: {
                    description: tr(
                      'publication:publications.editionDescription',
                    ),
                  },
                },
                {
                  name: 'publishedOn',
                  type: 'date',
                  admin: { date: { pickerAppearance: 'dayOnly' } },
                },
              ],
            },
            // The names the whole publication is printed under, and the
            // ePub's creators, as `byline.publications` offers them;
            // `authors` says who may edit it.
            ...bylineFields({
              descriptions: {
                byline: tr('publication:publications.bylineDescription'),
                printedByline: tr('publication:printedBylineDescription'),
              },
              labels: {
                name: ({ t }) => t('general:name'),
                printedByline: tr('publication:printedByline'),
              },
              mode: byline.publications,
              relationTo: slugs.biographies,
            }),
            {
              name: 'authors',
              type: 'relationship',
              relationTo: slugs.users,
              hasMany: true,
              // Staff accounts, never in a visitor's answer.
              access: { read: canManagePublicationsField },
              admin: {
                description: tr('publication:publications.authorsDescription'),
              },
            },
          ],
        },
        {
          label: ({ t }) => t('upload:download'),
          fields: [
            {
              name: 'provenance',
              type: 'select',
              required: true,
              defaultValue: 'authored',
              options: [
                {
                  label: tr('publication:publications.provenanceAuthored'),
                  value: 'authored',
                },
                {
                  label: tr('publication:publications.provenanceDigitized'),
                  value: 'digitized',
                },
              ],
              admin: {
                description: tr(
                  'publication:publications.provenanceDescription',
                ),
              },
            },
            {
              name: 'original',
              type: 'upload',
              relationTo: FILES_SLUG,
              admin: {
                condition: (data) => data?.provenance === 'digitized',
                description: tr('publication:publications.originalDescription'),
              },
            },
            {
              name: 'epubChangedAt',
              type: 'date',
              admin: {
                date: { pickerAppearance: 'dayAndTime' },
                description: tr(
                  'publication:publications.epubChangedAtDescription',
                ),
                readOnly: true,
              },
            },
            {
              name: 'epubGeneratedAt',
              type: 'date',
              admin: {
                date: { pickerAppearance: 'dayAndTime' },
                readOnly: true,
              },
            },
          ],
        },
        metaTab({ media: slugs.media }),
      ],
    },
    accessField({ copied: false }),
  ],
  versions: {
    drafts: true,
  },
})
