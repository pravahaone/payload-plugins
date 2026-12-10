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
  Field,
  NumberFieldSingleValidation,
  RelationshipFieldSingleValidation,
  SelectField,
  Tab,
} from 'payload'
import { number } from 'payload/shared'

import { metaTab } from '@pravahaone/payload-fields/seo'
import { idOf } from '@pravahaone/shared'

import { can, eventReadAccess } from '../access/predicates'
import {
  eventCalendarEndpoint,
  siteCalendarEndpoint,
} from '../endpoints/calendar'
import { checkInStaffField } from '../fields/check-in-staff'
import { pricingField } from '../fields/pricing'
import { waiverField, waiverRuleField } from '../fields/waiver'
import { cancelWithEvent } from '../hooks/cancel-with-event'
import { followPlace } from '../hooks/follow-place'
import { followSessionTimes } from '../hooks/follow-session-times'
import { lockWaiver } from '../hooks/lock-waiver'
import { promoteOnCapacity } from '../hooks/promote-on-capacity'
import { refuseWhileRegistered } from '../hooks/refuse-while-registered'
import { storeSpan } from '../hooks/store-span'
import { askedWaiver } from '../lib/waiver'
import type { ResolvedReservationOptions } from '../options'
import { followReminderHours } from '../server/reminder'
import { eventAskedWaiverOnRead, locationWaiverSetting } from '../server/waiver'
import {
  EVENTS_SLUG,
  LOCATIONS_SLUG,
  REGISTRATIONS_SLUG,
  STAY_TYPES_SLUG,
} from '../slugs'
import { groupLabel, tr } from '../translations/labels'
import type { Event } from '../types'

/** A session time's zone, stored beside it and always its location's. */
const ON_THE_PLACE_CLOCK = {
  override: ({ baseField }: { baseField: SelectField }) => ({
    ...baseField,
    hooks: { beforeValidate: [followPlace] },
  }),
}

/** A day and a time: Payload's default picker takes a day alone, at noon. */
const DAY_AND_TIME = { date: { pickerAppearance: 'dayAndTime' as const } }

/** An event that asks a waiver names its document, or its location does. */
const namesTheWaiverAsked: RelationshipFieldSingleValidation = async (
  value,
  { data, req },
) => {
  const event = (data ?? {}) as Pick<Event, 'location' | 'waiverRule'>
  const location = await locationWaiverSetting(req, event.location)
  const asked = askedWaiver({
    documents: [value, location?.waiver],
    rules: [event.waiverRule, location?.waiverRule],
  })
  return asked && idOf(asked.document) === undefined
    ? req.t('reservation:events.waiverNeeded' as never)
    : true
}

/**
 * Returns the event's waiver fields: whether it asks for a waiver and which
 * (`waiverRule`, `waiver`), and the result, `askedWaiver`, which a page reads.
 * An app without legal documents gets none of them.
 */
const eventWaiverFields = (documents: CollectionSlug): Field[] => [
  waiverRuleField(tr('reservation:events.waiverRuleDescription')),
  waiverField({
    description: tr('reservation:events.waiverDescription'),
    documents,
    validate: namesTheWaiverAsked,
  }),
  {
    name: 'askedWaiver',
    type: 'relationship',
    relationTo: documents,
    virtual: true,
    // What a page reads as the waiver its guests accept.
    admin: { disabled: true },
    hooks: {
      afterRead: [
        async ({ data, req }) =>
          data?.id === undefined
            ? null
            : (idOf(
                (await eventAskedWaiverOnRead(req, data as Event))?.document,
              ) ?? null),
      ],
    },
  },
]

/** How much of an event a registration may cover. */
const ATTENDANCE_POLICIES = [
  { label: tr('reservation:attendance.wholeEvent'), value: 'whole-event' },
  { label: tr('reservation:attendance.anySessions'), value: 'any-sessions' },
] as const

/** Whether an event offers a bed, and to whom. */
const LODGING_OFFERS = [
  { label: tr('reservation:lodgingOffers.none'), value: 'none' },
  { label: tr('reservation:lodgingOffers.optional'), value: 'optional' },
  { label: tr('reservation:lodgingOffers.required'), value: 'required' },
] as const

/** Which nights a linked stay covers. */
const LODGING_NIGHTS = [
  { label: tr('reservation:lodgingNights.fixed'), value: 'fixed' },
  { label: tr('reservation:lodgingNights.extendable'), value: 'extendable' },
] as const

/**
 * Returns the lodging tab: the bed an event offers its registrants, booked as a
 * stay.
 */
const lodgingTab = (currency: string): Tab => ({
  label: tr('reservation:events.tabLodging'),
  fields: [
    {
      name: 'lodging',
      type: 'group',
      admin: {
        description: tr('reservation:events.lodgingDescription'),
      },
      fields: [
        {
          name: 'offer',
          type: 'select',
          required: true,
          defaultValue: 'none',
          options: [...LODGING_OFFERS],
        },
        {
          name: 'stayTypes',
          type: 'relationship',
          relationTo: STAY_TYPES_SLUG,
          hasMany: true,
          admin: {
            condition: (_data, siblingData) => siblingData?.offer !== 'none',
            description: tr('reservation:events.stayTypesDescription'),
          },
        },
        {
          name: 'nights',
          type: 'select',
          required: true,
          defaultValue: 'fixed',
          options: [...LODGING_NIGHTS],
          admin: {
            condition: (_data, siblingData) => siblingData?.offer !== 'none',
            description: tr('reservation:events.nightsDescription'),
          },
        },
        pricingField({
          currency,
          description: tr('reservation:events.lodgingPricingDescription'),
          inheritable: true,
          nights: true,
        }),
      ],
    },
  ],
})

/**
 * Requires a session's capacity while the event takes registrations, naming the
 * session without one; an event closed to registration needs none. Refuses to
 * clear a capacity while a registration holds or waits for a place at the
 * session.
 */
const capacityWhileOpen: NumberFieldSingleValidation = async (value, args) => {
  if (value !== null && value !== undefined) return number(value, args)
  const { data, id, req, siblingData } = args
  const session = siblingData as { id?: string; label?: null | string }
  const name = session.label || String(session.id ?? '')
  if (
    (data as { registrationOpen?: boolean | null })?.registrationOpen !== false
  ) {
    return req.t(
      'reservation:events.capacityNeeded' as never,
      { session: name } as never,
    )
  }
  if (id === undefined || !session.id) return true
  const { totalDocs } = await req.payload.count({
    collection: REGISTRATIONS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { event: { equals: id } },
        { 'sessions.session': { equals: session.id } },
        { status: { in: ['attended', 'confirmed', 'pending', 'waitlisted'] } },
      ],
    },
  })
  return totalDocs === 0
    ? true
    : req.t(
        'reservation:events.capacityHeld' as never,
        { count: totalDocs, session: name } as never,
      )
}

/**
 * An event people register for: one row however many days or slots it
 * runs, each a session with its own capacity, at one location. Content
 * for the public site (a page, search, the location's page) with drafts,
 * and the thing a registration points at. Registration is open while the
 * event is published and `registrationOpen`; the sessions' capacities are
 * what the registration request counts against. `lodging` is the event's
 * offer of a bed at its location: a confirmed registration that asked for one gets a linked
 * stay reservation, pending until a coordinator allocates a room. `pricing` is what a registration costs
 * and how it is settled; the lodging group's own price overrides the
 * stay type's for a bed booked with the event. A published
 * save that raises a capacity or adds a session promotes the waitlist,
 * and one that moves a session's time moves its registrations with it,
 * their guests told. Its `waiverRule` and `waiver` say whether a
 * waiver is asked and which, its location's where it says nothing;
 * `askedWaiver` is the result, frozen for its registrants at the first
 * acceptance and locked from then on. It may
 * carry `links` its ticket and messages show.
 */
export const events = ({
  currency,
  gifts,
  places,
  seo,
  slugs,
  stays,
  waivers,
}: ResolvedReservationOptions): CollectionConfig => ({
  slug: EVENTS_SLUG,
  access: {
    create: can('manageEvents'),
    delete: can('manageEvents'),
    read: eventReadAccess,
    // Old published versions keep what was since changed: staff only.
    readVersions: can('manageEvents', 'manageBookings', 'checkInGuestsAt'),
    update: can('manageEvents'),
  },
  // The calendar files, public as the pages are: the site's or a location's
  // to subscribe to, and one event's to add. Before Payload's own routes,
  // so `/calendar.ics` is never read as an id.
  endpoints: [siteCalendarEndpoint, eventCalendarEndpoint],
  hooks: {
    afterChange: [
      cancelWithEvent,
      followSessionTimes,
      followReminderHours,
      promoteOnCapacity,
    ],
    beforeChange: [...(waivers ? [lockWaiver] : []), storeSpan],
    beforeDelete: [refuseWhileRegistered],
  },
  admin: {
    defaultColumns: [
      'title',
      places ? 'location' : 'venue',
      'registrationOpen',
      '_status',
      'updatedAt',
    ],
    description: tr('reservation:events.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'title',
  },
  fields: [
    { name: 'title', type: 'text', required: true, localized: true },
    { name: 'slug', type: 'slug', useAsSlug: 'title' },
    // Where it is held: one of the site's locations where it has the
    // location plugin, which then keeps its clock, and in any site a venue
    // in words. With both, it is held at the venue and organized by the
    // location (`eventPlace`).
    ...(places
      ? [
          {
            name: 'location',
            type: 'relationship' as const,
            relationTo: LOCATIONS_SLUG,
            admin: {
              description: tr('reservation:events.locationDescription'),
              position: 'sidebar' as const,
            },
          },
        ]
      : []),
    {
      name: 'venue',
      type: 'text',
      localized: true,
      maxLength: 200,
      admin: {
        description: tr('reservation:events.venueDescription'),
        position: 'sidebar',
      },
    },
    // "Write the report": a new post in a drawer with its kind, event,
    // location and title filled. Shown once the event is saved and has
    // started; it stores nothing. Kept only where the site's posts take
    // reports (`fitWriteReport`).
    {
      name: 'writeReport',
      type: 'ui',
      admin: {
        components: {
          Field: {
            clientProps: { posts: slugs.posts },
            path: '@pravahaone/payload-reservation/client#WriteReport',
          },
        },
        position: 'sidebar',
      },
    },
    // Called off, and said so: the page stays, a subscribed calendar is
    // told, and no new registration is taken.
    {
      name: 'cancelled',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: tr('reservation:events.cancelledDescription'),
        position: 'sidebar',
      },
    },
    // The span of the sessions, kept at every save: what a listing sorts
    // and windows by, and the calendar draws.
    {
      name: 'startTime',
      type: 'date',
      admin: { hidden: true },
      index: true,
    },
    {
      name: 'endTime',
      type: 'date',
      admin: { hidden: true },
      index: true,
    },
    {
      name: 'registrationOpen',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description: tr('reservation:events.registrationOpenDescription'),
        position: 'sidebar',
      },
    },
    {
      type: 'tabs',
      tabs: [
        {
          label: tr('reservation:events.tabEvent'),
          fields: [
            {
              name: 'heroImage',
              type: 'upload',
              relationTo: slugs.media,
              admin: {
                description: tr('reservation:events.heroImageDescription'),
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
            },
          ],
        },
        {
          label: tr('reservation:events.tabSessions'),
          fields: [
            {
              name: 'attendance',
              type: 'select',
              required: true,
              defaultValue: 'whole-event',
              options: [...ATTENDANCE_POLICIES],
              admin: {
                description: tr('reservation:events.attendanceDescription'),
              },
            },
            {
              name: 'sessions',
              type: 'array',
              required: true,
              minRows: 1,
              admin: {
                description: tr('reservation:events.sessionsDescription'),
              },
              fields: [
                {
                  name: 'label',
                  type: 'text',
                  localized: true,
                  admin: {
                    description: tr(
                      'reservation:events.sessionLabelDescription',
                    ),
                  },
                },
                {
                  name: 'place',
                  type: 'text',
                  localized: true,
                  maxLength: 200,
                  admin: {
                    description: tr(
                      'reservation:events.sessionPlaceDescription',
                    ),
                  },
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'startTime',
                      type: 'date',
                      required: true,
                      admin: DAY_AND_TIME,
                      timezone: ON_THE_PLACE_CLOCK,
                    },
                    {
                      name: 'endTime',
                      type: 'date',
                      required: true,
                      admin: DAY_AND_TIME,
                      timezone: ON_THE_PLACE_CLOCK,
                    },
                    {
                      name: 'capacity',
                      type: 'number',
                      min: 1,
                      validate: capacityWhileOpen,
                      admin: {
                        description: tr(
                          'reservation:events.capacityDescription',
                        ),
                      },
                    },
                  ],
                },
              ],
            },
            {
              name: 'selfServiceDeadlineHours',
              type: 'number',
              min: 1,
              admin: {
                description: tr(
                  'reservation:events.selfServiceDeadlineHoursDescription',
                ),
              },
            },
            {
              name: 'reminderHoursBefore',
              type: 'number',
              min: 1,
              admin: {
                description: tr(
                  'reservation:events.reminderHoursBeforeDescription',
                ),
                step: 1,
              },
            },
            checkInStaffField(slugs.users),
            {
              name: 'largestParty',
              type: 'number',
              min: 1,
              admin: {
                description: tr('reservation:events.largestPartyDescription'),
                step: 1,
              },
            },
            // What a registration asks of each person in a party; numbers
            // (adults and children) unless names are asked.
            {
              name: 'party',
              type: 'group',
              label: tr('reservation:events.partyLabel'),
              fields: [
                {
                  name: 'askNames',
                  type: 'checkbox',
                  defaultValue: false,
                  label: tr('reservation:events.askNames'),
                  admin: {
                    description: tr('reservation:events.askNamesDescription'),
                  },
                },
                {
                  name: 'countMinors',
                  type: 'checkbox',
                  defaultValue: true,
                  label: tr('reservation:events.countMinors'),
                  admin: {
                    description: tr(
                      'reservation:events.countMinorsDescription',
                    ),
                  },
                },
              ],
            },
            {
              name: 'checkInOpensMinutesBefore',
              type: 'number',
              label: tr('reservation:events.checkInOpensMinutesBefore'),
              min: 0,
              admin: {
                description: tr(
                  'reservation:events.checkInOpensMinutesBeforeDescription',
                ),
                step: 5,
              },
            },
          ],
        },
        {
          label: tr('reservation:events.tabTerms'),
          fields: [
            ...(waivers ? eventWaiverFields(slugs.legalDocuments) : []),
            {
              name: 'links',
              type: 'array',
              admin: {
                description: tr('reservation:events.linksDescription'),
              },
              fields: [
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'label',
                      type: 'text',
                      required: true,
                      localized: true,
                    },
                    { name: 'url', type: 'text', required: true },
                  ],
                },
              ],
            },
          ],
        },
        ...(stays ? [lodgingTab(currency)] : []),
        {
          label: tr('reservation:events.tabPricing'),
          fields: [
            pricingField({
              currency,
              description: tr('reservation:events.pricingDescription'),
              gifts,
              vouch: true,
            }),
          ],
        },
        ...(seo ? [metaTab({ media: slugs.media })] : []),
      ],
    },
  ],
  versions: {
    drafts: true,
  },
})
