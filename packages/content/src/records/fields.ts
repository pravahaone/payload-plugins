import type {
  CollectionSlug,
  Field,
  GroupField,
  SelectField,
  SelectFieldSingleValidation,
  UploadField,
} from 'payload'

import { slugifyValue } from '@pravahaone/shared/payload'

import { tr } from '../translations/labels'
import type { MarkedLanguageOption } from './languages'
import type { RecordKind } from './options'

/** Builds a record's localized name and the slug made from it. */
export const nameFields = (): Field[] => [
  {
    name: 'name',
    type: 'text',
    label: ({ t }) => t('general:name'),
    localized: true,
    required: true,
  },
  { name: 'slug', type: 'slug', slugify: slugifyValue, useAsSlug: 'name' },
]

/** Builds a picture field, from the app's upload collection. */
export const pictureField = (
  name: 'picture' | 'portrait',
  media: string,
): UploadField => ({
  name,
  type: 'upload',
  label: tr(name === 'portrait' ? 'content:portrait' : 'content:picture'),
  relationTo: media as CollectionSlug,
})

/** Builds a description field: a few localized sentences, as on a card. */
export const descriptionField = (name: 'biography' | 'description'): Field => ({
  name,
  type: 'textarea',
  label: tr(
    name === 'biography' ? 'content:biographyText' : 'content:description',
  ),
  localized: true,
  admin: {
    description: tr(
      name === 'biography'
        ? 'content:biographyTextDescription'
        : 'content:descriptionDescription',
    ),
  },
})

/**
 * Builds the kind field from `kinds`: a select, which Postgres stores as an
 * enum type, so a kind added later needs its value in that type.
 */
export const kindField = (kinds: readonly RecordKind[]): SelectField => ({
  name: 'kind',
  type: 'select',
  label: tr('content:kind'),
  options: kinds.map(({ label, value }) => ({
    label: label.startsWith('content:') ? tr(label as never) : label,
    value,
  })),
  admin: { description: tr('content:kindDescription') },
})

/** Builds the address field: a street, a town, or both, as far as known. */
export const addressField = (): Field => ({
  name: 'address',
  type: 'text',
  label: tr('content:address'),
  localized: true,
  admin: { description: tr('content:addressDescription') },
})

/**
 * Builds the coordinates field: latitude and longitude in decimal degrees,
 * both or neither. Not the fields plugin's own, whose entry needs
 * `lib-address`, which an app with records need not install.
 */
export const coordinatesField = (): GroupField => ({
  name: 'coordinates',
  type: 'group',
  label: tr('content:coordinates'),
  admin: { description: tr('content:coordinatesDescription') },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'latitude',
          type: 'number',
          label: ({ t }) => t('fields:latitude'),
          admin: { step: 0.000001 },
          min: -90,
          max: 90,
        },
        {
          name: 'longitude',
          type: 'number',
          label: ({ t }) => t('fields:longitude'),
          admin: { step: 0.000001 },
          min: -180,
          max: 180,
        },
      ],
    },
  ],
  validate: (value, { req }) => {
    const { latitude, longitude } = (value ?? {}) as {
      latitude?: null | number
      longitude?: null | number
    }
    const hasLatitude = typeof latitude === 'number'
    const hasLongitude = typeof longitude === 'number'
    return (
      hasLatitude === hasLongitude || req.t('content:coordinatesBoth' as never)
    )
  },
})

/**
 * Builds the `link` group: where to send the reader, to one of `pages`, a
 * URL, or nowhere. Held once on the record, so every mention links the
 * same way.
 */
export const readerLinkField = (pages: string): GroupField => ({
  name: 'link',
  type: 'group',
  label: tr('content:whereToSend'),
  admin: { description: tr('content:whereToSendDescription') },
  fields: [
    {
      name: 'type',
      type: 'radio',
      defaultValue: 'none',
      options: [
        { label: tr('content:linkNone'), value: 'none' },
        { label: tr('content:linkPage'), value: 'page' },
        { label: tr('content:linkUrl'), value: 'url' },
      ],
      admin: { layout: 'horizontal' },
    },
    {
      name: 'page',
      type: 'relationship',
      relationTo: pages as CollectionSlug,
      admin: { condition: (_, siblingData) => siblingData?.type === 'page' },
    },
    {
      name: 'url',
      type: 'text',
      admin: { condition: (_, siblingData) => siblingData?.type === 'url' },
    },
  ],
})

/**
 * Builds the field for the language a sibling text is written in, from
 * `languages`, so the page sets `lang` on it; required once that text is
 * given.
 */
export const languageField = (
  name: string,
  languages: readonly MarkedLanguageOption[],
  {
    label,
    of,
  }: {
    label: SelectField['label']
    /** The sibling field whose text this names the language of. */
    of: string
  },
): SelectField => ({
  name,
  type: 'select',
  label,
  options: languages.map(({ label, value }) => ({
    label: label.startsWith('content:') ? tr(label as never) : label,
    value,
  })),
  validate: ((value, { req, siblingData }) =>
    Boolean(value) ||
    !(siblingData as Record<string, unknown>)[of] ||
    req.t(
      'content:languageRequired' as never,
    )) satisfies SelectFieldSingleValidation,
})
