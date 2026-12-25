import {
  BlockquoteFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  lexicalEditor,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'
import type {
  CollectionConfig,
  CollectionSlug,
  Config,
  Field,
  PayloadRequest,
} from 'payload'

import { SITEMAP_TAG } from '@pravahaone/payload-content/lib'
import {
  addressFields,
  addressValidation,
  coordinatesField,
  googleAddressComponents,
  placeIdFields,
} from '@pravahaone/payload-fields/address'
import { hoursField } from '@pravahaone/payload-fields/hours'
import { phoneFields } from '@pravahaone/payload-fields/phone'
import { revalidateAddressed, slugifyValue } from '@pravahaone/shared/payload'

import { can, canFieldLevel } from '../access'
import { timezoneField } from '../fields/time-zone'
import { LOCATIONS_TAG } from '../lib/locations-tag'
import { buildLocationSitePath } from '../lib/routes'
import { getLocationOptions, type ResolvedLocationOptions } from '../options'
import { LEGAL_ENTITIES_SLUG, LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import { assertNoRequiredReferences } from './assert-no-required-references'
import {
  ensureMainLocation,
  assertNotMainLocation,
  setMainKey,
} from './main-location'

/**
 * The cache clearing of a location's page in every language, the footer's
 * list and the sitemap after any change, since a changed name or `active`
 * shows in each.
 */
const revalidateLocation = revalidateAddressed<{
  id: number | string
  slug?: null | string
}>({
  pathOf: (location) =>
    location.slug ? buildLocationSitePath(location.slug) : undefined,
  revalidate: (req) => getLocationOptions(req.payload).revalidate,
  tags: [LOCATIONS_TAG, SITEMAP_TAG],
})

/**
 * The most phone numbers a location keeps, such as a main line, a direct
 * line and an after-hours line.
 */
const LOCATION_MAX_PHONE_NUMBERS = 5

/**
 * The fields of a place beyond its address, in schema.org's terms: what
 * people call it, the larger place it is officially in where that differs
 * from the postal city, and when it is open. Each is optional and goes into
 * the structured data and the location header block when set.
 */
const PLACE_FIELDS: Field[] = [
  {
    name: 'alternateName',
    type: 'text',
    localized: true,
    admin: {
      description: tr('location:alternateNameDescription'),
    },
  },
  {
    name: 'containedInPlace',
    type: 'text',
    localized: true,
    admin: {
      description: tr('location:containedInPlaceDescription'),
    },
  },
  hoursField({
    description: tr('location:hoursDescription'),
  }),
]

type PhoneRows = { phones?: { isPrimary?: boolean; label?: string }[] }

/**
 * Returns the `phones` field: a location's numbers, one row each with a
 * label used once, at most one of them primary.
 */
const phonesField = (defaultCountry: string): Field => ({
  name: 'phones',
  type: 'array',
  maxRows: LOCATION_MAX_PHONE_NUMBERS,
  admin: {
    description: tr('location:phonesDescription'),
    initCollapsed: true,
    components: {
      RowLabel: '@pravahaone/payload-fields/phone/client#PhoneRowLabel',
    },
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'label',
          type: 'text',
          validate: (
            value: unknown,
            { data, req }: { data: unknown; req: PayloadRequest },
          ) =>
            !value ||
            ((data as PhoneRows)?.phones ?? []).filter(
              (phone) => phone.label === value,
            ).length < 2 ||
            req.t('location:phone.labelUnique' as never),
          admin: { width: '25%' },
        },
        ...phoneFields({
          defaultCountry: () => defaultCountry,
          placeholder: '(555) 555-0134',
          required: true,
        }),
        {
          name: 'isPrimary',
          type: 'checkbox',
          defaultValue: false,
          label: tr('location:phone.primary'),
          admin: {
            description: tr('location:phone.primaryDescription'),
            width: '10%',
          },
          validate: (
            value: unknown,
            { data, req }: { data: unknown; req: PayloadRequest },
          ) =>
            !value ||
            ((data as PhoneRows)?.phones ?? []).filter(
              (phone) => phone.isPrimary,
            ).length < 2 ||
            req.t('location:phone.onePrimary' as never),
        },
      ],
    },
  ],
})

/**
 * Returns the `address` field: a location's one address, a group of its
 * parts with a search above them and a check below, the app's own where it
 * gives them, else Google's.
 */
const addressField = ({
  check,
  defaultCountry,
  google,
  search,
}: ResolvedLocationOptions['address']): Field => {
  const builtIn = googleAddressComponents(google)
  const lookup = addressValidation({
    check: check ?? builtIn.check,
    search: search ?? builtIn.search,
  })
  return {
    name: 'address',
    type: 'group',
    label: tr('location:address'),
    admin: { description: tr('location:addressDescription') },
    fields: [
      lookup.search,
      {
        type: 'row',
        fields: addressFields({ defaultCountry: () => defaultCountry }),
      },
      { type: 'row', fields: placeIdFields() },
      coordinatesField(),
      ...lookup.columns,
      lookup.check,
    ],
  }
}

/**
 * Returns the `locations` collection: the physical places the organization
 * operates from, each with a name, a hero image, a description, one address,
 * its phone numbers and a slug. Anyone reads an active location, since each
 * has a landing page and a footer link; a holder of `manageLocations` reads
 * the rest and writes. `orderable` lets editors set the footer's order by
 * drag and drop. Where `slugMap.pages` is in `collections`, a location lists
 * the pages that name it.
 */
export const createLocationsCollection = (
  { address, collections, slugMap: slugs }: ResolvedLocationOptions,
  config: Config,
): CollectionConfig => ({
  slug: LOCATIONS_SLUG,
  orderable: true,
  access: {
    create: can('manageLocations'),
    delete: can('manageLocations'),
    // Only staff read a location that is not active (not yet announced, or
    // closed).
    read: (args) =>
      can('manageLocations')(args) || { active: { equals: true } },
    update: can('manageLocations'),
  },
  admin: {
    defaultColumns: ['name', 'slug', 'active'],
    description: tr('location:locationsDescription'),
    useAsTitle: 'name',
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description: tr('location:activeDescription'),
      },
    },
    {
      name: 'main',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: tr('location:mainDescription'),
        position: 'sidebar',
      },
      // A copy is another branch: the location it was copied from stays main.
      hooks: { beforeDuplicate: [() => false] },
    },
    {
      name: 'mainKey',
      type: 'text',
      unique: true,
      admin: { hidden: true },
      hooks: { beforeChange: [setMainKey] },
    },
    timezoneField(config),
    {
      name: 'legalEntity',
      type: 'relationship',
      relationTo: LEGAL_ENTITIES_SLUG,
      admin: {
        description: tr('location:legalEntityDescription'),
        position: 'sidebar',
      },
    },
    {
      name: 'heroImage',
      type: 'upload',
      relationTo: slugs.media as CollectionSlug,
      admin: {
        description: tr('location:heroImageDescription'),
      },
    },
    {
      name: 'description',
      type: 'richText',
      localized: true,
      editor: lexicalEditor({
        features: ({ rootFeatures }) => [
          ...rootFeatures,
          HeadingFeature({ enabledHeadingSizes: ['h3', 'h4'] }),
          UnorderedListFeature(),
          BlockquoteFeature(),
          HorizontalRuleFeature(),
        ],
      }),
      admin: {
        description: tr('location:descriptionDescription'),
      },
    },
    addressField(address),
    phonesField(address.defaultCountry),
    {
      name: 'email',
      type: 'email',
      // Where mail to the location goes, such as a contact form routed to
      // it; not public, so it cannot be harvested from the app's pages.
      access: { read: canFieldLevel('manageLocations') },
      admin: { description: tr('location:emailDescription') },
    },
    ...PLACE_FIELDS,
    { name: 'slug', type: 'slug', slugify: slugifyValue, useAsSlug: 'name' },
    ...(collections.includes(slugs.pages)
      ? [
          {
            name: 'pages',
            type: 'join' as const,
            collection: slugs.pages as CollectionSlug,
            on: 'location',
            admin: {
              defaultColumns: ['title', 'path', '_status'],
              description: tr('location:pagesDescription'),
            },
          },
        ]
      : []),
  ],
  hooks: {
    afterChange: [revalidateLocation.afterChange],
    afterDelete: [revalidateLocation.afterDelete],
    beforeChange: [ensureMainLocation, revalidateLocation.beforeChange],
    beforeDelete: [assertNotMainLocation, assertNoRequiredReferences],
  },
  timestamps: true,
  versions: false,
})
