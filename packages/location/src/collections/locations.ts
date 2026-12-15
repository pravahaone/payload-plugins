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
import { revalidateAddressed } from '@pravahaone/shared/payload'

import { can, canFieldLevel } from '../access'
import { timeZoneField } from '../fields/time-zone'
import { LOCATIONS_TAG } from '../lib/locations-tag'
import { locationSitePath } from '../lib/routes'
import { locationOptions, type ResolvedLocationOptions } from '../options'
import { LEGAL_ENTITIES_SLUG, LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'
import {
  keepAMainLocation,
  keepTheMainLocation,
  mainKeyOf,
} from './main-location'
import { refuseWhileRequired } from './refuse-while-required'

/**
 * A location's page in every language, the footer's list and the sitemap,
 * purged after any change, since a changed name or a flipped `active`
 * shows in each.
 */
const revalidateLocation = revalidateAddressed<{
  id: number | string
  slug?: null | string
}>({
  pathOf: (location) =>
    location.slug ? locationSitePath(location.slug) : undefined,
  revalidate: (req) => locationOptions(req.payload).revalidate,
  tags: [LOCATIONS_TAG, SITEMAP_TAG],
})

/**
 * A location has several numbers at most: a main line, a direct line, an
 * after-hours line. Its own cap, not the per-person one of the account
 * model, because a switchboard is nobody's identity.
 */
const LOCATION_MAX_PHONE_NUMBERS = 5

/**
 * What every site needs of a place beyond its address, in
 * schema.org's terms: what people call it, the larger
 * place it is officially in where that differs from the postal city, and
 * when it is open. Each is optional and goes into the structured data and
 * the location header when set.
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

/** The location's numbers, one labeled row each, at most one of them primary. */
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
 * A physical place the organization operates from. Public: every active
 * location has a landing page and a footer link, so the active ones read
 * for everyone; `location.manageLocations` reads the rest and writes. The collection carries what every
 * site needs of a place: a name, a hero image, a description, one
 * address, its phone numbers and a slug; a module that needs more of a
 * location (who approves a booking there, whether store orders can be
 * collected there) adds its own fields to the collection, as Payload's
 * plugins do, and owns their meaning.
 *
 * The address and phones are built on `@pravahaone/payload-fields`, so a
 * location's address gets the same validation, the same map place ids and
 * the same E.164 normalization as a member's. The address is one group: a
 * location is one place with one street address.
 *
 * `orderable` gives editors the footer's order by drag and drop; the readers
 * sort by the `_order` field it maintains.
 *
 * Built from the resolved options: when `pages` is among the collections
 * carrying the `location` relationship, a location lists the pages about
 * it, which in `tree` mode is where an editor sees which locations have no
 * page yet; the hero image comes from the site's upload
 * collection.
 */
export const locations = (
  { address, collections, slugs }: ResolvedLocationOptions,
  config: Config,
): CollectionConfig => ({
  slug: LOCATIONS_SLUG,
  orderable: true,
  access: {
    create: can('manageLocations'),
    delete: can('manageLocations'),
    // A location that is not active (not yet announced, or closed) is staff's.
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
    },
    {
      name: 'mainKey',
      type: 'text',
      unique: true,
      admin: { hidden: true },
      hooks: { beforeChange: [mainKeyOf] },
    },
    timeZoneField(config),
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
    { name: 'slug', type: 'slug', useAsSlug: 'name' },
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
    beforeChange: [keepAMainLocation, revalidateLocation.beforeChange],
    beforeDelete: [keepTheMainLocation, refuseWhileRequired],
  },
  timestamps: true,
  versions: false,
})
