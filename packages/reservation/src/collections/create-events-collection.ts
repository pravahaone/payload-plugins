import {
  BlockquoteFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  lexicalEditor,
  UnorderedListFeature,
} from '@payloadcms/richtext-lexical'
import type {
  ArrayFieldValidation,
  CollectionConfig,
  CollectionSlug,
  Condition,
  DateFieldValidation,
  Field,
  NumberFieldSingleValidation,
  PayloadRequest,
  RelationshipFieldSingleValidation,
  SelectField,
  Tab,
} from 'payload'
import { array, date, number } from 'payload/shared'

import { DAY } from '@pravahaone/payload-fields/day'
import { metaTab } from '@pravahaone/payload-fields/seo'
import { getId, getSiteTimezone } from '@pravahaone/shared'
import { slugifyValue } from '@pravahaone/shared/payload'

import { can, canReadEvents } from '../access/predicates'
import {
  eventCalendarEndpoint,
  siteCalendarEndpoint,
} from '../endpoints/calendar'
import { checkInStaffField } from '../fields/check-in-staff'
import { pricingField } from '../fields/pricing'
import { waiverField, waiverRuleField } from '../fields/waiver'
import { assertCanChangeWaiver } from '../hooks/assert-can-change-waiver'
import { assertNoRegistrations } from '../hooks/assert-no-registrations'
import { cancelRegistrationsWithEvent } from '../hooks/cancel-registrations-with-event'
import { promoteWaitlistOnCapacity } from '../hooks/promote-waitlist-on-capacity'
import { setAllDayTime, setSessionDay } from '../hooks/set-all-day-session'
import { setEventSpan } from '../hooks/set-event-span'
import { setEventTimezone } from '../hooks/set-event-timezone'
import { syncRegistrationTimes } from '../hooks/sync-registration-times'
import { resolveWaiver } from '../lib/waiver'
import type { ResolvedReservationOptions } from '../options'
import { requeueReminders } from '../server/reminder'
import {
  resolveEventWaiverOnRead,
  getLocationWaiverSetting,
} from '../server/waiver'
import {
  EVENTS_SLUG,
  LOCATIONS_SLUG,
  REGISTRATIONS_SLUG,
  STAY_TYPES_SLUG,
} from '../slugs'
import { groupLabel, tr } from '../translations/labels'
import type { Event } from '../types'

/**
 * The override of an event time's zone field, which `setEventTimezone` sets
 * to the event location's zone. A new time starts in the app's zone, as a date
 * field with no `timezone` object of its own does; with none, the panel would
 * read the time typed on the staff member's own clock and send no zone.
 */
const EVENT_TIMEZONE_FIELD = {
  override: ({ baseField }: { baseField: SelectField }) => ({
    ...baseField,
    defaultValue: ({ req }: { req: PayloadRequest }) =>
      getSiteTimezone(req.payload),
    hooks: { beforeValidate: [setEventTimezone] },
  }),
}

/**
 * The date picker for a day and a time; Payload's default picks a day alone, at
 * noon.
 */
const DAY_AND_TIME = { date: { pickerAppearance: 'dayAndTime' as const } }

/** Shows a session's days in place of its times. */
const isAllDay: Condition = (_data, siblingData) => Boolean(siblingData?.allDay)

/** Refuses an all-day session's last day that is before its first. */
const validateLastDay: DateFieldValidation = (value, args) => {
  const valid = date(value, args)
  if (valid !== true || !value) return valid
  const { firstDay } = args.siblingData as { firstDay?: null | string }
  return !firstDay || new Date(value) >= new Date(firstDay)
    ? true
    : args.req.t('reservation:events.lastDayTooEarly' as never)
}

/**
 * Refuses an event that asks for a waiver when neither it nor its location
 * names the waiver's document.
 */
const validateWaiverDocument: RelationshipFieldSingleValidation = async (
  value,
  { data, req },
) => {
  const event = (data ?? {}) as Pick<Event, 'location' | 'waiverRule'>
  const location = await getLocationWaiverSetting(req, event.location)
  const asked = resolveWaiver({
    documents: [value, location?.waiver],
    rules: [event.waiverRule, location?.waiverRule],
  })
  return asked && getId(asked.document) === undefined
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
    validate: validateWaiverDocument,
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
            : (getId(
                (await resolveEventWaiverOnRead(req, data as Event))?.document,
              ) ?? null),
      ],
    },
  },
]

/** How much of an event a registration may cover. */
const ATTENDANCE_POLICIES = [
  { label: tr('reservation:attendance.wholeEvent'), value: 'whole-event' },
  { label: tr('reservation:attendance.anySessions'), value: 'any-sessions' },
  { label: tr('reservation:attendance.oneSession'), value: 'one-session' },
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

/** Whether an event's bed covers the night after its last day. */
const LODGING_LAST_NIGHTS = [
  { label: tr('reservation:lodgingLastNight.after'), value: 'after' },
  { label: tr('reservation:lodgingLastNight.before'), value: 'before' },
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
        {
          name: 'lastNight',
          type: 'select',
          required: true,
          defaultValue: 'after',
          label: tr('reservation:events.lastNight'),
          options: [...LODGING_LAST_NIGHTS],
          admin: {
            condition: (_data, siblingData) => siblingData?.offer !== 'none',
            description: tr('reservation:events.lastNightDescription'),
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

/** Refuses a time registration closes that is not after the time it opens. */
const validateRegistrationClose: DateFieldValidation = (value, args) => {
  const valid = date(value, args)
  if (valid !== true || !value) return valid
  const { registrationOpensAt: opens } = (args.data ?? {}) as Partial<Event>
  return !opens || new Date(value) > new Date(opens)
    ? true
    : args.req.t('reservation:events.registrationClosesTooEarly' as never)
}

/**
 * Requires a session's capacity while the event takes registrations, naming the
 * session without one; an event closed to registration needs none. Refuses to
 * clear a capacity while a registration holds or waits for a place at the
 * session.
 */
const validateSessionCapacity: NumberFieldSingleValidation = async (
  value,
  args,
) => {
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
 * Refuses a save that drops a session a registration still names, cancelled
 * ones aside: the registration would keep a session the event no longer has,
 * and a session sent again without its row id is such a drop, which would
 * let its places be taken twice. Staff change or cancel those registrations
 * first. The sessions kept are held against what the registrations name, not
 * against the document before the save, which after a draft is the draft:
 * a draft save is not validated, so the refusal comes at publishing.
 */
const validateSessionsKept: ArrayFieldValidation = async (value, args) => {
  const valid = await array(value, args)
  if (valid !== true) return valid
  const { id, previousValue, req } = args
  if (id === undefined) return true
  const kept = new Set(
    (value as { id?: null | string }[] | null | undefined)?.map(
      (row) => row.id,
    ),
  )
  const { docs } = await req.payload.find({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { sessions: true },
    where: {
      and: [{ event: { equals: id } }, { status: { not_equals: 'cancelled' } }],
    },
  })
  const held = new Map<string, number>()
  for (const registration of docs as {
    sessions?: null | { session?: null | string }[]
  }[]) {
    for (const { session } of registration.sessions ?? []) {
      if (session && !kept.has(session)) {
        held.set(session, (held.get(session) ?? 0) + 1)
      }
    }
  }
  const [first] = held
  if (!first) return true
  const [session, count] = first
  const label = (
    previousValue as { id?: null | string; label?: null | string }[] | null
  )?.find((row) => row.id === session)?.label
  return req.t(
    'reservation:events.sessionHeld' as never,
    { count, session: label || session } as never,
  )
}

/**
 * Returns the `events` collection, for events people register for: one document
 * however many days or time slots it runs, each a session with its own
 * capacity, at one location, with drafts. Registration is open while the event
 * is published and `registrationOpen` is set; requests count against the
 * sessions' capacities.
 *
 * `lodging` offers a bed at the event's location: a confirmed registration that
 * asks for one gets a linked stay, pending until a coordinator allocates a
 * room. `pricing` is what a registration costs and how it is paid.
 *
 * A published save that raises a capacity or adds a session promotes the
 * waitlist; one that moves a session moves its registrations and tells their
 * guests. `waiverRule` and `waiver` say whether a waiver is asked and which,
 * else the location's; `askedWaiver` is the result, fixed once a guest accepts.
 */
export const createEventsCollection = ({
  currency,
  donationsWithBookings,
  places,
  seo,
  slugMap: slugs,
  stays,
  waivers,
}: ResolvedReservationOptions): CollectionConfig => ({
  slug: EVENTS_SLUG,
  access: {
    create: can('manageEvents'),
    delete: can('manageEvents'),
    read: canReadEvents,
    // Older versions keep what was since changed, so only staff read them.
    readVersions: can('manageEvents', 'manageBookings', 'checkInGuestsAt'),
    update: can('manageEvents'),
  },
  // The public calendar files, listed before Payload's own routes so that
  // `/calendar.ics` is never read as an id.
  endpoints: [siteCalendarEndpoint, eventCalendarEndpoint],
  hooks: {
    afterChange: [
      cancelRegistrationsWithEvent,
      syncRegistrationTimes,
      requeueReminders,
      promoteWaitlistOnCapacity,
    ],
    beforeChange: [...(waivers ? [assertCanChangeWaiver] : []), setEventSpan],
    beforeDelete: [assertNoRegistrations],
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
    { name: 'slug', type: 'slug', slugify: slugifyValue, useAsSlug: 'title' },
    // With both a location and a venue, the event is held at the venue and
    // organized by the location (`getEventVenue`).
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
    // Removed where the app's posts take no reports
    // (`configureWriteReportButton`).
    {
      name: 'writeReport',
      type: 'ui',
      admin: {
        components: {
          Field: {
            clientProps: { posts: slugs.posts },
            path: '@pravahaone/payload-reservation/client#WriteReportButton',
          },
        },
        position: 'sidebar',
      },
    },
    // A cancelled event keeps its page, shows as cancelled in subscribed
    // calendars, and takes no new registration.
    {
      name: 'cancelled',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: tr('reservation:events.cancelledDescription'),
        position: 'sidebar',
      },
    },
    // The earliest session start and latest session end, and whether every
    // session is all-day, set on every save, for sorting and filtering lists
    // and for the calendar.
    {
      name: 'allDay',
      type: 'checkbox',
      defaultValue: false,
      admin: { hidden: true },
    },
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
      name: 'registrationOpensAt',
      type: 'date',
      label: tr('reservation:events.registrationOpensAt'),
      admin: {
        ...DAY_AND_TIME,
        description: tr('reservation:events.registrationWindowDescription'),
        position: 'sidebar',
      },
      timezone: EVENT_TIMEZONE_FIELD,
    },
    {
      name: 'registrationClosesAt',
      type: 'date',
      label: tr('reservation:events.registrationClosesAt'),
      admin: { ...DAY_AND_TIME, position: 'sidebar' },
      timezone: EVENT_TIMEZONE_FIELD,
      validate: validateRegistrationClose,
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
              validate: validateSessionsKept,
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
                  name: 'allDay',
                  type: 'checkbox',
                  defaultValue: false,
                  label: tr('reservation:events.allDay'),
                  admin: {
                    description: tr('reservation:events.allDayDescription'),
                  },
                },
                {
                  type: 'row',
                  fields: [
                    {
                      name: 'firstDay',
                      type: 'date',
                      required: true,
                      admin: { ...DAY, condition: isAllDay },
                      hooks: { beforeValidate: [setSessionDay] },
                      label: tr('reservation:events.firstDay'),
                    },
                    {
                      name: 'lastDay',
                      type: 'date',
                      admin: {
                        ...DAY,
                        condition: isAllDay,
                        description: tr(
                          'reservation:events.lastDayDescription',
                        ),
                      },
                      hooks: { beforeValidate: [setSessionDay] },
                      label: tr('reservation:events.lastDay'),
                      validate: validateLastDay,
                    },
                  ],
                },
                // The condition is the row's, not the fields': a field with
                // one is optional in the generated types.
                {
                  type: 'row',
                  admin: {
                    condition: (_data, siblingData) => !siblingData?.allDay,
                  },
                  fields: [
                    {
                      name: 'startTime',
                      type: 'date',
                      required: true,
                      admin: DAY_AND_TIME,
                      hooks: { beforeValidate: [setAllDayTime] },
                      timezone: EVENT_TIMEZONE_FIELD,
                    },
                    {
                      name: 'endTime',
                      type: 'date',
                      required: true,
                      admin: DAY_AND_TIME,
                      hooks: { beforeValidate: [setAllDayTime] },
                      timezone: EVENT_TIMEZONE_FIELD,
                    },
                  ],
                },
                {
                  name: 'capacity',
                  type: 'number',
                  min: 1,
                  validate: validateSessionCapacity,
                  admin: {
                    description: tr('reservation:events.capacityDescription'),
                  },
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
              donationsWithBookings,
              vouch: true,
            }),
          ],
        },
        ...(seo ? [metaTab({ media: slugs.media })] : []),
      ],
    },
  ],
  versions: {
    // As pages and posts: a draft is published on a day set ahead.
    drafts: { schedulePublish: true },
  },
})
