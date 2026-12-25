import type {
  CollectionConfig,
  CollectionSlug,
  Field,
  TextFieldSingleValidation,
} from 'payload'

import { hoursField } from '@pravahaone/payload-fields/hours'
import { revalidateAddressed } from '@pravahaone/shared/payload'

import { SITEMAP_TAG } from '../lib/sitemap-tag'
import { getContentOptions } from '../options'
import { createMoveRedirectHooks } from '../redirects/create-move-redirect-hooks'
import { tr } from '../translations/labels'
import { dateWithPrecisionField } from './dates'
import {
  addressField,
  coordinatesField,
  descriptionField,
  kindField,
  languageField,
  nameFields,
  pictureField,
  readerLinkField,
} from './fields'
import type { EditorialRecordsConfig } from './options'

/**
 * Builds a record collection with what the records share: drafts, so a
 * record is written before it is shown; the app's access; and a field that
 * titles it.
 */
const createRecordCollection = (
  {
    admin,
    fields,
    labels,
    slug,
    title = 'name',
    tree,
  }: {
    admin: CollectionConfig['admin']
    fields: Field[]
    labels: CollectionConfig['labels']
    slug: string
    /** The field that titles a record in the panel. */
    title?: string
    /** Whether a record may be inside another of its kind, as a tree. */
    tree?: boolean
  },
  { access }: EditorialRecordsConfig,
): CollectionConfig => ({
  slug,
  access: {
    create: access.create,
    delete: access.write,
    read: access.read,
    // A published version keeps what was since removed, so versions are for
    // whoever writes. A boolean, since a constraint on `_status` names no
    // field of the versions.
    readVersions: async (args) => Boolean(await access.write(args)),
    update: access.write,
  },
  admin: {
    ...admin,
    useAsTitle: title,
  },
  fields,
  // A parent through Payload's hierarchy, which adds the collection's
  // own `parent` relationship and refuses a circle.
  ...(tree
    ? { hierarchy: { parentFieldName: 'parent', slugField: 'slug' } }
    : {}),
  labels,
  versions: { drafts: true },
})

/**
 * Builds the biographies collection: public records of people, never users.
 * Where a biography has a page, a change purges it and the sitemap, and a
 * new slug leaves a redirect from the old address.
 */
export const createBiographiesCollection = (
  config: EditorialRecordsConfig,
): CollectionConfig => {
  const { biographyPath } = config
  const collection = createRecordCollection(
    {
      slug: config.slugMap.biographies,
      admin: {
        defaultColumns: ['name', 'role', '_status', 'updatedAt'],
        description: tr('content:biographyDescription'),
      },
      labels: {
        plural: tr('content:biographies'),
        singular: tr('content:biography'),
      },
      fields: [
        ...nameFields(),
        pictureField('portrait', config.slugMap.media),
        {
          name: 'role',
          type: 'text',
          label: tr('content:role'),
          localized: true,
          admin: { description: tr('content:roleDescription') },
        },
        descriptionField('biography'),
        {
          name: 'earlierName',
          type: 'text',
          label: tr('content:earlierName'),
          localized: true,
          admin: { description: tr('content:earlierNameDescription') },
        },
        // Only with languages to mark it in: unmarked, it is never shown.
        ...(config.languages.length > 0
          ? [
              {
                type: 'row' as const,
                fields: [
                  {
                    name: 'nameInScript',
                    type: 'text' as const,
                    label: tr('content:nameInScript'),
                    admin: {
                      description: tr('content:nameInScriptDescription'),
                      width: '60%',
                    },
                  },
                  {
                    ...languageField('nameLanguage', config.languages, {
                      label: tr('content:nameLanguage'),
                      of: 'nameInScript',
                    }),
                    admin: { width: '40%' },
                  },
                ],
              },
            ]
          : []),
        dateWithPrecisionField('born', { label: tr('content:born') }),
        dateWithPrecisionField('died', { label: tr('content:died') }),
        {
          name: 'tenure',
          type: 'text',
          label: tr('content:tenure'),
          localized: true,
          admin: { description: tr('content:tenureDescription') },
        },
        readerLinkField(config.slugMap.pages),
      ],
    },
    config,
  )
  if (biographyPath === false) return collection
  const { afterChange, afterDelete, beforeChange } = revalidateAddressed<{
    id: number | string
    slug?: null | string
  }>({
    pathOf: ({ slug }) => (slug ? `${biographyPath}/${slug}` : undefined),
    revalidate: (req) => getContentOptions(req.payload).revalidate,
    tags: [SITEMAP_TAG],
  })
  const moves = createMoveRedirectHooks({
    address: (slug) => `${biographyPath}/${slug}`,
    addressField: 'slug',
    collection: config.slugMap.biographies as CollectionSlug,
  })
  return {
    ...collection,
    hooks: {
      afterChange: [moves.afterChange as never, afterChange as never],
      afterDelete: [afterDelete as never],
      beforeChange: [moves.beforeChange as never, beforeChange as never],
      beforeDelete: [moves.beforeDelete],
    },
  }
}

/** Builds the places collection: places the content mentions, as a tree. */
export const createPlacesCollection = (
  config: EditorialRecordsConfig,
): CollectionConfig =>
  createRecordCollection(
    {
      slug: config.slugMap.places,
      admin: {
        defaultColumns: ['name', 'kind', 'parent', '_status', 'updatedAt'],
        description: tr('content:placeDescription'),
      },
      labels: { plural: tr('content:places'), singular: tr('content:place') },
      tree: true,
      fields: [
        ...nameFields(),
        pictureField('picture', config.slugMap.media),
        descriptionField('description'),
        kindField(config.kinds.places),
        addressField(),
        coordinatesField(),
        readerLinkField(config.slugMap.pages),
      ],
    },
    config,
  )

/** Builds the facilities collection: the organization's buildings, a tree. */
export const createFacilitiesCollection = (
  config: EditorialRecordsConfig,
): CollectionConfig =>
  createRecordCollection(
    {
      slug: config.slugMap.facilities,
      admin: {
        defaultColumns: ['name', 'kind', 'parent', '_status', 'updatedAt'],
        description: tr('content:facilityDescription'),
      },
      labels: {
        plural: tr('content:facilities'),
        singular: tr('content:facility'),
      },
      tree: true,
      fields: [
        ...nameFields(),
        pictureField('picture', config.slugMap.media),
        descriptionField('description'),
        kindField(config.kinds.facilities),
        coordinatesField(),
        hoursField({ description: tr('content:hoursDescription') }),
        readerLinkField(config.slugMap.pages),
      ],
    },
    config,
  )

/**
 * Builds the timeline entries collection: dated moments, as far as the
 * date is known, with an optional end; what happened, in a line and a few
 * sentences; and whose life and which place they belong to. A timeline is
 * a listing of these, by date.
 */
export const createTimelineEntriesCollection = (
  config: EditorialRecordsConfig,
): CollectionConfig =>
  createRecordCollection(
    {
      slug: config.slugMap.timelineEntries,
      admin: {
        defaultColumns: ['title', 'when', '_status', 'updatedAt'],
        description: tr('content:timelineEntryDescription'),
      },
      labels: {
        plural: tr('content:timelineEntries'),
        singular: tr('content:timelineEntry'),
      },
      title: 'title',
      fields: [
        {
          name: 'title',
          type: 'text',
          label: tr('content:title'),
          localized: true,
          required: true,
        },
        dateWithPrecisionField('when', {
          description: tr('content:whenDescription'),
          end: true,
          label: tr('content:when'),
          required: true,
        }),
        {
          name: 'summary',
          type: 'textarea',
          label: tr('content:summary'),
          localized: true,
          admin: { description: tr('content:summaryDescription') },
        },
        pictureField('picture', config.slugMap.media),
        {
          type: 'row',
          fields: [
            {
              name: 'biographies',
              type: 'relationship',
              hasMany: true,
              label: tr('content:people'),
              relationTo: config.slugMap.biographies as CollectionSlug,
              admin: {
                description: tr('content:peopleDescription'),
                width: '50%',
              },
            },
            {
              name: 'place',
              type: 'relationship',
              label: tr('content:place'),
              relationTo: config.slugMap.places as CollectionSlug,
              admin: { width: '50%' },
            },
          ],
        },
        readerLinkField(config.slugMap.pages),
      ],
    },
    config,
  )

/**
 * Builds the quotes collection: sayings in the reader's language, with the
 * original, its language and a transliteration where they were first said
 * in another; who said it, whose translation it is, and where it is from.
 * A quote is published only once someone has checked it against its
 * source. Its translations are not machine-translated.
 */
export const createQuotesCollection = (
  config: EditorialRecordsConfig,
): CollectionConfig =>
  createRecordCollection(
    {
      slug: config.slugMap.quotes,
      admin: {
        defaultColumns: ['text', 'speaker', '_status', 'updatedAt'],
        description: tr('content:quoteDescription'),
      },
      labels: {
        plural: tr('content:quotes'),
        singular: tr('content:quote'),
      },
      title: 'text',
      fields: [
        {
          name: 'text',
          type: 'textarea',
          admin: {
            description: tr('content:quoteTextDescription'),
            rows: 4,
          },
          label: tr('content:quoteText'),
          localized: true,
          required: true,
        },
        // Only with languages to mark it in: unmarked, it is never shown.
        ...(config.languages.length > 0
          ? [
              {
                type: 'row' as const,
                fields: [
                  {
                    name: 'original',
                    type: 'textarea' as const,
                    admin: {
                      description: tr('content:quoteOriginalDescription'),
                      rows: 4,
                      width: '70%',
                    },
                    label: tr('content:quoteOriginal'),
                  },
                  {
                    ...languageField('originalLanguage', config.languages, {
                      label: tr('content:quoteOriginalLanguage'),
                      of: 'original',
                    }),
                    admin: { width: '30%' },
                  },
                ],
              },
            ]
          : []),
        {
          name: 'transliteration',
          type: 'textarea',
          admin: {
            description: tr('content:quoteTransliterationDescription'),
            rows: 3,
          },
          label: tr('content:quoteTransliteration'),
        },
        {
          type: 'row',
          fields: [
            {
              name: 'speaker',
              type: 'relationship',
              admin: { width: '50%' },
              label: tr('content:quoteSpeaker'),
              relationTo: config.slugMap.biographies as CollectionSlug,
            },
            {
              name: 'translator',
              type: 'text',
              admin: {
                description: tr('content:quoteTranslatorDescription'),
                width: '50%',
              },
              label: tr('content:quoteTranslator'),
              localized: true,
            },
          ],
        },
        {
          type: 'row',
          fields: [
            {
              name: 'work',
              type: 'text',
              admin: { width: '40%' },
              label: tr('content:quoteWork'),
              localized: true,
            },
            {
              name: 'reference',
              type: 'text',
              admin: {
                description: tr('content:quoteReferenceDescription'),
                width: '30%',
              },
              label: tr('content:quoteReference'),
            },
            {
              name: 'cite',
              type: 'text',
              admin: { width: '30%' },
              label: tr('content:quoteCite'),
            },
          ],
        },
        {
          name: 'checked',
          type: 'group',
          admin: { description: tr('content:quoteCheckedDescription') },
          label: tr('content:quoteChecked'),
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'against',
                  type: 'text',
                  admin: { width: '50%' },
                  label: tr('content:quoteCheckedAgainst'),
                  // Published only once checked: a draft may wait.
                  validate: ((value, { data, req }) =>
                    Boolean(value) ||
                    (data as { _status?: unknown })._status !== 'published' ||
                    req.t(
                      'content:quoteUnchecked' as never,
                    )) satisfies TextFieldSingleValidation,
                },
                {
                  name: 'by',
                  type: 'text',
                  admin: { width: '25%' },
                  label: tr('content:quoteCheckedBy'),
                },
                {
                  name: 'on',
                  type: 'date',
                  admin: { width: '25%' },
                  label: tr('content:quoteCheckedOn'),
                },
              ],
            },
          ],
        },
      ],
    },
    config,
  )
