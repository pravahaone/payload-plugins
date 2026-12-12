import { payloadReserve } from 'payload-reserve'

import {
  definePlugin,
  type CollectionConfig,
  type Config,
  type Field,
  type Plugin,
  type TaskConfig,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import {
  wholeAmount,
  PAYMENT_PLUGIN_SLUG,
  registerAllocationTargets,
  registerRefunds,
} from '@pravahaone/payload-payment'
import { registerStripeWebhooks } from '@pravahaone/payload-payment/stripe'
import { siteCountryOf } from '@pravahaone/shared'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  requirePermissions,
  requireRecipients,
  staffOnlyAuthorship,
  staffOnlyAuthorshipOf,
  warnWithoutTransactions,
  withOverride,
} from '@pravahaone/shared/payload'

import {
  allocatesStay,
  can,
  canFieldLevel,
  makesStay,
  readsBookingInternals,
  stayAccess,
  stayReadAccess,
  staySetupAccess,
} from './access/predicates'
import { events } from './collections/events'
import { registrations } from './collections/registrations'
import { waiverSnapshots } from './collections/waiver-snapshots'
import { reservationCheckoutEndpoint } from './endpoints/checkout'
import { notRightStayEndpoint } from './endpoints/not-right'
import { requestReservationEndpoint } from './endpoints/request'
import { STAY_CHECK_IN_ENDPOINTS } from './endpoints/stay-check-in'
import {
  stayHousesEndpoint,
  stayPricingEndpoint,
} from './endpoints/stay-pricing'
import {
  cancelVisitorStayEndpoint,
  viewVisitorStayEndpoint,
} from './endpoints/visitor-stay'
import { eventField } from './fields/event-field'
import { freeStayField } from './fields/free-stay'
import { guestContactField } from './fields/guest-contact'
import { guestPartyField, requesterGenderField } from './fields/guest-party'
import { bookedByField, hostedGuestRows } from './fields/hosted-guest'
import { stayPurposeOptions } from './fields/options'
import { paymentField } from './fields/payment'
import { pricingField } from './fields/pricing'
import { stayCheckInStampFields } from './fields/stay-check-in'
import {
  waiverField,
  waiverRuleField,
  waiverSnapshotLinkField,
} from './fields/waiver'
import { checkPartyLinks } from './hooks/check-party-links'
import { clearLinksOnErasure } from './hooks/clear-links-on-erasure'
import { deriveGuestCount } from './hooks/derive-guest-count'
import { derivePaymentStatus } from './hooks/derive-payment-status'
import { enforceApproval } from './hooks/enforce-approval'
import { enforceCancellationWindow } from './hooks/enforce-cancellation-window'
import { enforceEditWindow } from './hooks/enforce-edit-window'
import {
  expireCheckoutOnCancel,
  expireCheckoutOnDelete,
} from './hooks/expire-checkout-on-cancel'
import { followRoomLocation } from './hooks/follow-room-location'
import { followZoneOnCorrection } from './hooks/follow-zone-on-correction'
import {
  enforceOccupant,
  stampBookedBy,
  stampWaiverAcceptedBy,
} from './hooks/hosted-guest'
import { linkedGuestView } from './hooks/linked-guest-view'
import { notifyStayCancelled } from './hooks/notify-stay-cancelled'
import { notifyStayChanged } from './hooks/notify-stay-changed'
import { notifyStayConfirmed } from './hooks/notify-stay-confirmed'
import { refuseDeletingPaidBooking } from './hooks/refuse-deleting-paid'
import { refuseWhileStaying } from './hooks/refuse-while-staying'
import { settleReportWhenPaid } from './hooks/report-ends-when-paid'
import { requoteStay } from './hooks/requote-stay'
import { resolveStayDeadlineHours } from './hooks/resolve-deadline'
import { stampCheckOut } from './hooks/stamp-check-out'
import { stampStayLocation } from './hooks/stamp-stay-location'
import { stampWaiverAcceptedAt } from './hooks/stamp-waiver'
import { tellLinkedGuests } from './hooks/tell-linked-guests'
import { stampRegistrationPublicId } from './hooks/ticket'
import { cancelWithEventTask } from './jobs/cancel-with-event'
import { clearGuestContactTask } from './jobs/clear-guest-contact'
import { expireCheckoutTask } from './jobs/expire-checkout'
import { followZoneTask } from './jobs/follow-zone'
import { lapseStayTask, queueStayLapse } from './jobs/lapse-stay'
import { linkedStayTask } from './jobs/linked-stay'
import { remindTask } from './jobs/remind'
import { remindPaymentTask } from './jobs/remind-payment'
import {
  LONGEST_STAY_NIGHTS,
  reservationOptionsStore,
  resolveReservationOptions,
  STAYS_ONLY_PERMISSIONS,
  type Permission,
  type ReservationOptions,
  type ResolvedReservationOptions,
} from './options'
import { RESERVATION_PERMISSIONS } from './roles'
import { RESERVATION_STRIPE_WEBHOOKS } from './server/checkout'
import {
  reservationAllocationTargets,
  STAYS_TARGET,
} from './server/inbox-target'
import { reservationRefunds } from './server/refunds'
import {
  EVENTS_SLUG,
  LOCATIONS_SLUG,
  RESERVATIONS_SLUG,
  REGISTRATIONS_SLUG,
  STAY_ROOMS_SLUG,
  STAY_SCHEDULES_SLUG,
  STAY_TYPES_SLUG,
} from './slugs'
import { translations } from './translations'
import { everyLanguage, tr } from './translations/labels'

/** The detail fields a guest may edit only before the self-service deadline. */
const GUEST_EDITABLE_DETAILS = [
  'gender',
  'purpose',
  'purposeOther',
  'reference',
  'travelNotes',
] as const

/**
 * Adds the fields booking needs to the `locations` collection:
 * `selfServiceDeadlineHours`, the location's override of the self-service
 * deadline; `guestContact`, whom its stays' guests are told to contact; and
 * `waiverRule` and `waiver`, the waiver its events and stay types ask for where
 * they name none. It names no staff: the app's permissions say who coordinates
 * or checks guests in there.
 */
const locationFields = (
  payloadConfig: Config,
  { country, slugs, waivers }: ResolvedReservationOptions,
): void => {
  const fields: Field[] = [
    {
      name: 'selfServiceDeadlineHours',
      type: 'number',
      min: 1,
      admin: {
        description: tr(
          'reservation:stays.locationSelfServiceDeadlineHoursDescription',
        ),
      },
    },
    guestContactField(() => country),
    ...(waivers
      ? [
          waiverRuleField(
            tr('reservation:stays.locationWaiverRuleDescription'),
          ),
          waiverField({
            description: tr('reservation:stays.locationWaiverDescription'),
            documents: slugs.legalDocuments,
          }),
        ]
      : []),
  ]
  payloadConfig.collections = (payloadConfig.collections ?? []).map(
    (collection) =>
      collection.slug === LOCATIONS_SLUG
        ? { ...collection, fields: [...collection.fields, ...fields] }
        : collection,
  )
}

/**
 * Adds the hook that moves a location's events when its `timeZone` is
 * corrected.
 */
const followLocationZones = (payloadConfig: Config): void => {
  payloadConfig.collections = (payloadConfig.collections ?? []).map(
    (collection) =>
      collection.slug === LOCATIONS_SLUG
        ? {
            ...collection,
            hooks: {
              ...collection.hooks,
              afterChange: [
                ...(collection.hooks?.afterChange ?? []),
                followZoneOnCorrection,
              ],
            },
          }
        : collection,
  )
}

/**
 * Stays on `payload-reserve`: rooms are resources, stay types are services,
 * a stay is a reservation, and the plugin's availability, conflict
 * detection and status machine are used as they are. What the module adds
 * on top of the plugin's own fields: the guest party the count is derived
 * from, the purpose and travel details, the waiver, the assigned
 * coordinator, the request endpoint, and the hooks that decide who may
 * confirm and when a guest may still change or cancel. The plugin's own
 * notice period is set to zero so that its fixed number never fires and
 * the module's per-booking deadline is the one that holds.
 *
 * Every override's `fields` spreads the plugin's defaults first: the
 * function's result is the whole field list.
 */
/** Stay types, rooms and schedules: read by whoever works with stays, changed by whoever sets them up. */
const setupAccess = staySetupAccess('manageStaySetup', [
  'manageBookings',
  'coordinateStaysAt',
])

const MINUTES_A_NIGHT = 24 * 60

/**
 * A stay type's length, as the stays plugin reads it: always `flexible`, so
 * a stay ends when its guest said it would, between the type's `duration`
 * (the shortest stay, a night by default) and the longest stay. A `fixed`
 * type would replace the guest's departure with its own length, and a
 * `full-day` one end the stay the day it began.
 */
const flexibleStayField = (field: Field): Field => {
  if (!fieldAffectsData(field)) return field
  if (field.name === 'durationType' && field.type === 'select') {
    return {
      ...field,
      defaultValue: 'flexible',
      admin: { ...field.admin, hidden: true },
      hooks: { ...field.hooks, beforeChange: [() => 'flexible'] },
    }
  }
  if (field.name === 'duration' && field.type === 'number') {
    return {
      ...field,
      defaultValue: MINUTES_A_NIGHT,
      admin: {
        ...field.admin,
        description: tr('reservation:stays.stayTypeDurationDescription'),
      },
    }
  }
  return field
}

const stays = (
  {
    access,
    country,
    currency,
    genders,
    gifts,
    ageOfMajority,
    slugs,
    waivers,
  }: ResolvedReservationOptions,
  payloadConfig: Config,
  disabled: boolean,
): Plugin =>
  payloadReserve({
    // Typed a string, but only ever set as each collection's `admin.group`,
    // which takes a record per language.
    adminGroup: everyLanguage(
      (file) => file.reservation['stays.reservations'],
    ) as unknown as string,
    // A visitor with no account may ask for a stay, as the guest they name; a stay type that should not take one says so
    // on its own `allowGuestBooking`.
    allowGuestBooking: true,
    cancellationNoticePeriod: 0,
    // A disabled plugin shows no calendar and no field that asks the
    // plugin's routes, which it does not mount.
    ...(disabled && {
      components: {
        availabilityOverview: false,
        availabilityTimeField: false,
        calendarView: false,
        customerField: false,
        dashboardWidget: false,
      },
    }),
    // A schedule holds every stay to one day's hours, which a stay of
    // nights never fits, and only a member's own request was held to it:
    // a room's schedule has no say over stays.
    enforceSchedule: false,
    // A stay may be placed in a room that does not list its type when none
    // that does is free; the coordinator settles room and type on
    // confirming (`placeStay`).
    enforceServiceMatch: false,
    // A stay keeps the departure its guest asked for (every stay type is
    // flexible, below), up to the longest stay.
    maxFlexibleDuration: LONGEST_STAY_NIGHTS * MINUTES_A_NIGHT,
    slugs: {
      resources: STAY_ROOMS_SLUG,
      schedules: STAY_SCHEDULES_SLUG,
      services: STAY_TYPES_SLUG,
      reservations: RESERVATIONS_SLUG,
    },
    // Who the plugin treats as staff, where staff and customers share the
    // users collection. The site's users carry no role field, so the
    // plugin is given the site's permissions: whoever looks after bookings or
    // coordinates stays. The plugin then lets them move a stay's
    // status, and `enforceApproval` and the collection's access decide
    // which stays and which moves.
    // shortcut: payload-reserve asks of a user alone, so a permission gets
    // the config the plugin was given and no Payload; upgrade when it
    // hands the request.
    staff: {
      isStaff: (user) => {
        const req = {
          payload: { config: payloadConfig },
          user,
        } as unknown as Parameters<Permission>[0]['req']
        // A stay coordinator anywhere: which stays is the collection's access.
        const coordinates = access.coordinateStaysAt({ req })
        return (
          access.manageBookings({ req }) === true ||
          coordinates === true ||
          (Array.isArray(coordinates) && coordinates.length > 0)
        )
      },
    },
    // The plugin keeps one zone for its admin calendar's days: the site's.
    // A stay's own nights are its house's (`placeStay`, the request form).
    timezone: payloadConfig.admin?.timezones?.defaultTimezone ?? 'UTC',
    userCollection: slugs.users,
    access: {
      // A stay is read and changed by its owner, by whoever looks after
      // bookings, and by a coordinator of the location its room is at; it is
      // deleted by whoever looks after bookings. A guest its party links to
      // reads it, as `linkedGuestView` leaves it.
      reservations: {
        create: makesStay,
        delete: can('manageBookings'),
        read: stayReadAccess,
        update: stayAccess,
      },
      // The set-up a stay points at: whoever works with stays reads it (a
      // coordinator assigns a room), whoever sets stays up changes it.
      resources: setupAccess,
      schedules: setupAccess,
      services: setupAccess,
    },
    // The plugin turns Payload's authorship stamps off on its collections; a
    // person edits each of these, so each keeps them.
    collectionOverrides: {
      resources: {
        authorship: true,
        hooks: { afterChange: [followRoomLocation] },
        fields: ({ defaultFields }) => [
          ...defaultFields,
          // Each physical room is its own resource row; allocating a room
          // is a coordinator naming which one a reservation points at.
          {
            name: 'location',
            type: 'relationship',
            relationTo: LOCATIONS_SLUG,
            required: true,
            admin: {
              description: tr('reservation:stays.roomLocationDescription'),
              position: 'sidebar',
            },
          },
        ],
        labels: {
          singular: tr('reservation:stays.room'),
          plural: tr('reservation:stays.rooms'),
        },
      },
      services: {
        authorship: true,
        fields: ({ defaultFields }) => [
          ...defaultFields.map(flexibleStayField),
          pricingField({
            currency,
            description: tr('reservation:stays.stayTypePricingDescription'),
            gifts,
            nights: true,
          }),
          {
            name: 'nightValue',
            type: 'number',
            validate: wholeAmount,
            min: 0,
            admin: {
              description: tr('reservation:stays.nightValueDescription'),
              step: 1,
            },
          },
          ...(waivers
            ? [
                waiverRuleField(
                  tr('reservation:stays.stayTypeWaiverRuleDescription'),
                ),
                waiverField({
                  description: tr(
                    'reservation:stays.stayTypeWaiverDescription',
                  ),
                  documents: slugs.legalDocuments,
                }),
              ]
            : []),
        ],
        labels: {
          singular: tr('reservation:stays.stayType'),
          plural: tr('reservation:stays.stayTypes'),
        },
      },
      schedules: {
        authorship: true,
        labels: {
          singular: tr('reservation:stays.staySchedule'),
          plural: tr('reservation:stays.staySchedules'),
        },
      },
      reservations: {
        authorship: true,
        fields: ({ defaultFields }) => [
          ...defaultFields.map((field): Field => {
            if (!fieldAffectsData(field)) return field
            // The room and the stay type are allocated by staff: a guest's
            // write of either is dropped, as Payload drops a field its
            // access refuses. The guest may move the dates and the party
            // outside the self-service deadline, and the stay is quoted
            // again (`requoteStay`).
            if (field.name === 'resource' || field.name === 'service') {
              return {
                ...field,
                access: {
                  ...field.access,
                  create: allocatesStay,
                  update: allocatesStay,
                },
              } as Field
            }
            // The plugin's extra rooms and slots: the module books one room
            // per stay, so no request writes them; each would hold a room.
            if (field.name === 'items') {
              return {
                ...field,
                access: { create: () => false, update: () => false },
              } as Field
            }
            if (field.name === 'guestCount') {
              return {
                ...field,
                admin: {
                  ...field.admin,
                  description: tr('reservation:stays.guestCountDescription'),
                  readOnly: true,
                },
              } as Field
            }
            // The plugin's guest group carries the hosted guest: its own name, email and phone, plus the rows
            // every hosted booking has.
            if (field.name === 'guest' && field.type === 'group') {
              return {
                ...field,
                admin: {
                  ...field.admin,
                  description: tr('reservation:stays.guestDescription'),
                },
                fields: [...field.fields, ...hostedGuestRows(() => country)],
              }
            }
            return field
          }),
          // Where the stay is, for whoever may read the stay: the room is
          // staff's alone to read. Written by `stampStayLocation` from the
          // room, never by a request.
          {
            name: 'location',
            type: 'relationship',
            relationTo: LOCATIONS_SLUG,
            index: true,
            admin: {
              description: tr('reservation:stays.stayLocationDescription'),
              position: 'sidebar',
              readOnly: true,
            },
          },
          bookedByField(slugs.users),
          guestPartyField({
            ageOfMajority,
            genders,
            names: true,
            users: slugs.users,
          }),
          requesterGenderField(genders),
          {
            name: 'purpose',
            type: 'select',
            options: stayPurposeOptions(),
            admin: {
              description: tr('reservation:stays.purposeDescription'),
            },
          },
          {
            name: 'purposeOther',
            type: 'text',
            admin: {
              condition: (_data, siblingData) =>
                siblingData?.purpose === 'other',
              description: tr('reservation:stays.purposeOtherDescription'),
            },
          },
          {
            name: 'reference',
            type: 'text',
            label: tr('reservation:stays.referenceLabel'),
            admin: {
              description: tr('reservation:stays.referenceDescription'),
            },
          },
          {
            name: 'travelNotes',
            type: 'textarea',
            admin: {
              description: tr('reservation:stays.travelNotesDescription'),
            },
          },
          ...(waivers
            ? ([
                {
                  name: 'waiverAccepted',
                  type: 'checkbox',
                  defaultValue: false,
                  admin: {
                    description: tr(
                      'reservation:stays.waiverAcceptedDescription',
                    ),
                  },
                },
                // Stamped by `stampWaiverAcceptedAt` when the flag turns on;
                // field access drops a sent value before that hook runs.
                {
                  name: 'waiverAcceptedAt',
                  type: 'date',
                  access: { create: () => false, update: () => false },
                  admin: {
                    description: tr(
                      'reservation:stays.waiverAcceptedAtDescription',
                    ),
                    readOnly: true,
                  },
                },
                {
                  name: 'waiverAcceptedBy',
                  type: 'relationship',
                  relationTo: slugs.users,
                  access: {
                    create: () => false,
                    read: readsBookingInternals,
                    update: () => false,
                  },
                  admin: {
                    description: tr(
                      'reservation:stays.waiverAcceptedByDescription',
                    ),
                    readOnly: true,
                  },
                  custom: { excludeFromRecordsRegistry: true },
                },
              ] satisfies Field[])
            : []),
          {
            name: 'coordinator',
            type: 'relationship',
            relationTo: slugs.users,
            access: {
              create: canFieldLevel('manageBookings', 'coordinateStaysAt'),
              update: canFieldLevel('manageBookings', 'coordinateStaysAt'),
            },
            admin: {
              description: tr('reservation:stays.coordinatorDescription'),
            },
          },
          paymentField({ currency, users: slugs.users }),
          freeStayField(),
          ...stayCheckInStampFields(slugs.users),
          ...(waivers ? [waiverSnapshotLinkField()] : []),
          {
            name: 'registration',
            type: 'relationship',
            relationTo: REGISTRATIONS_SLUG,
            index: true,
            // Set when the registration books its bed; the stay takes the
            // event's deadline through it, so no request changes it.
            access: { create: () => false, update: () => false },
            admin: {
              description: tr('reservation:stays.registrationDescription'),
              readOnly: true,
            },
          },
        ],
        labels: {
          singular: tr('reservation:stays.reservation'),
          plural: tr('reservation:stays.reservations'),
        },
        endpoints: [
          requestReservationEndpoint,
          reservationCheckoutEndpoint,
          viewVisitorStayEndpoint,
          cancelVisitorStayEndpoint,
          notRightStayEndpoint,
          stayHousesEndpoint,
          stayPricingEndpoint,
          ...STAY_CHECK_IN_ENDPOINTS,
        ],
        hooks: {
          beforeChange: [
            checkPartyLinks,
            stampStayLocation,
            stampWaiverAcceptedAt,
            stampWaiverAcceptedBy,
            enforceEditWindow({
              fields: GUEST_EDITABLE_DETAILS,
              resolveDeadlineHours: resolveStayDeadlineHours,
            }),
            enforceCancellationWindow({
              resolveDeadlineHours: resolveStayDeadlineHours,
            }),
            requoteStay,
            derivePaymentStatus,
            stampCheckOut,
          ],
          beforeValidate: [
            stampBookedBy,
            enforceOccupant,
            deriveGuestCount,
            enforceApproval,
          ],
          afterChange: [
            expireCheckoutOnCancel as never,
            queueStayLapse as never,
            notifyStayConfirmed as never,
            notifyStayChanged as never,
            notifyStayCancelled as never,
            settleReportWhenPaid as never,
            tellLinkedGuests(RESERVATIONS_SLUG) as never,
          ],
          afterDelete: [expireCheckoutOnDelete as never],
          afterRead: [linkedGuestView(RESERVATIONS_SLUG)],
          beforeDelete: [refuseDeletingPaidBooking],
        },
      },
    },
  })

/**
 * The permissions a site gives: all of them with stays; without, all but
 * those only stays ask, and `manageLocations` too where it has no locations.
 */
const selectPermissions = (stays: boolean, places: boolean) =>
  Object.fromEntries(
    Object.entries(RESERVATION_PERMISSIONS).filter(
      ([name]) =>
        stays ||
        ((places || name !== 'manageLocations') &&
          !(STAYS_ONLY_PERMISSIONS as readonly string[]).includes(name)),
    ),
  )

/** The slug the plugin registers under; a site finds it in `plugins`. */
export const RESERVATION_PLUGIN_SLUG = '@pravahaone/payload-reservation'

/** The donation module's slug: the module that records a booking's gift. */
const DONATION_PLUGIN_SLUG = '@pravahaone/payload-donation'
const SEO_PLUGIN_SLUG = '@payloadcms/plugin-seo'
const CONTENT_PLUGIN_SLUG = '@pravahaone/payload-content'

declare module 'payload' {
  interface RegisteredPlugins {
    [RESERVATION_PLUGIN_SLUG]: ReservationOptions
  }
}

/**
 * Stays and events on the account model: stays on
 * `payload-reserve`, events and registrations as the plugin's own
 * collections. The processor, the account's customer, the webhook route
 * and the payments inbox are the payment plugin's (`@pravahaone/payload-payment`),
 * which the plugin requires and says so at boot. It runs after the location
 * plugin, whose collection it extends with what confirming a stay there
 * needs, and after the content plugin where there is one, whose posts and
 * albums may name an event; before the search and translation plugins
 * (`PLUGIN_ORDER.onPlaces`). Both are optional peers, read by slug and
 * never imported. The stays
 * plugin's own "Customer" strings read "Member" in the admin, since a
 * guest is an account.
 */
export const reservationPlugin = definePlugin<ReservationOptions>({
  slug: RESERVATION_PLUGIN_SLUG,
  order: PLUGIN_ORDER.onPlaces,
  plugin: async ({ config: payloadConfig, options, plugins }) => {
    if (!plugins[PAYMENT_PLUGIN_SLUG]) {
      throw new Error(
        'reservation: the plugin needs `paymentPlugin` among the plugins, which holds the card processor: its adapter, the account’s customer and the webhook route, and the payments inbox.',
      )
    }
    // Places are the location plugin's, optional:
    // read by slug where the site has them, a room's and an event's
    // location; a site without them has events with a venue, and no stays.
    const places = Boolean(
      payloadConfig.collections?.some(({ slug }) => slug === LOCATIONS_SLUG),
    )
    // A site without stays need not give what only stays ask.
    const staysOffered = options.stays === true
    requirePermissions(
      'reservation',
      selectPermissions(staysOffered, places),
      options.access,
    )
    requireRecipients(
      'reservation',
      staysOffered ? ['bookings', 'stays'] : ['bookings'],
      options.notify,
    )
    if (staysOffered && !places) {
      throw new Error(
        `reservation: stays are rooms at locations, and there is no collection with slug "${LOCATIONS_SLUG}". List locationPlugin() before this one, or leave \`stays\` off.`,
      )
    }
    const resolved: ResolvedReservationOptions = {
      ...resolveReservationOptions({
        ...options,
        // A gift is recorded by the donation module, discovered by its
        // slug among the plugins, never by an import.
        gifts:
          options.gifts ??
          Boolean((plugins as Record<string, unknown>)[DONATION_PLUGIN_SLUG]),
      }),
      country: siteCountryOf({ config: payloadConfig }) ?? 'US',
      places,
      // An event's `meta` tab is plugin-seo's fields, there where it runs.
      seo: Boolean((plugins as Record<string, unknown>)[SEO_PLUGIN_SLUG]),
    }
    // A waiver is a legal document of the site's; a site without them asks
    // none.
    resolved.waivers = Boolean(
      payloadConfig.collections?.some(
        ({ slug }) => slug === resolved.slugs.legalDocuments,
      ),
    )
    reservationOptionsStore.remember(payloadConfig, resolved)
    requireAppCollections(payloadConfig, resolved)
    const disabled = options.disabled === true
    const own = (collection: CollectionConfig) =>
      disabled ? inert(collection) : collection

    if (places) locationFields(payloadConfig, resolved)
    const { users } = resolved.slugs
    if (!payloadConfig.collections?.some(({ slug }) => slug === users)) {
      throw new Error(
        `reservation: no collection with slug "${users}"; list the plugin that adds it before this one.`,
      )
    }
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      staffOnlyAuthorship(
        await withOverride(
          'reservation',
          own(events(resolved)),
          resolved.overrides.events,
        ),
      ),
      // A member may change their own registration: the stamps are staff's.
      staffOnlyAuthorship(
        await withOverride(
          'reservation',
          own(registrations(resolved)),
          resolved.overrides.registrations,
        ),
        BOOKING_STAFF,
      ),
      ...(resolved.waivers
        ? [
            await withOverride(
              'reservation',
              own(waiverSnapshots(resolved.slugs.legalDocuments)),
              resolved.overrides.waiverSnapshots,
            ),
          ]
        : []),
    ]
    // A task's slug is a value of Payload's jobs table, and a scheduled one
    // adds its stats global, so a disabled plugin keeps its tasks, inert but
    // for the clearing of guests' contact details, which are still held.
    const tasks = [
      cancelWithEventTask,
      clearGuestContactTask,
      followZoneTask,
      expireCheckoutTask,
      linkedStayTask,
      remindTask(resolved.links),
      remindPaymentTask(resolved.links),
      ...(resolved.stays ? [lapseStayTask] : []),
    ] as unknown as TaskConfig[]
    payloadConfig.jobs = {
      ...payloadConfig.jobs,
      tasks: [
        ...(payloadConfig.jobs?.tasks ?? []),
        ...tasks.map((task) =>
          disabled && task !== (clearGuestContactTask as unknown)
            ? inertTask(task)
            : task,
        ),
      ],
    }
    mergeTranslations(payloadConfig, translations)

    const content = Boolean(
      (plugins as Record<string, unknown>)[CONTENT_PLUGIN_SLUG],
    )
    if (content) addEventField(payloadConfig, resolved)
    fitWriteReport(payloadConfig, resolved, content)
    let config = payloadConfig
    if (resolved.stays) config = await withStays(config, resolved, disabled)
    // An account's erasure clears the guest rows that link to it, which a
    // disabled plugin still holds.
    config.collections = (config.collections ?? []).map((collection) =>
      collection.slug === resolved.slugs.users
        ? {
            ...collection,
            hooks: {
              ...collection.hooks,
              beforeChange: [
                ...(collection.hooks?.beforeChange ?? []),
                clearLinksOnErasure as never,
              ],
            },
          }
        : collection,
    )

    // A disabled plugin still adds its collections and fields, so the
    // database schema stays the same, as in Payload's plugin template.
    if (disabled) return config

    // A row lock refuses where no transaction opens; said at boot.
    const { onInit: earlier } = config
    config.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'reservation')
    }
    if (places) followLocationZones(config)
    // The payment plugin's, in any site: the processor's events on its
    // route, and a registration or a stay as a target of its inbox.
    registerStripeWebhooks(config, 'reservation', RESERVATION_STRIPE_WEBHOOKS)
    registerRefunds(config, reservationRefunds)
    registerAllocationTargets(
      config,
      resolved.stays
        ? reservationAllocationTargets
        : reservationAllocationTargets.filter(
            (target) => target.key !== STAYS_TARGET,
          ),
    )
    // An account is the site's; that it is not deleted from under a stay
    // still holding a room is this plugin's to guard.
    if (resolved.stays) {
      config.collections = (config.collections ?? []).map((collection) =>
        collection.slug === resolved.slugs.users
          ? {
              ...collection,
              hooks: {
                ...collection.hooks,
                beforeDelete: [
                  ...(collection.hooks?.beforeDelete ?? []),
                  refuseWhileStaying,
                ],
              },
            }
          : collection,
      )
    }
    return config
  },
})

/**
 * Adds the stays plugin's collections, with this plugin's fields and the
 * site's overrides. Disabled, the stays plugin runs on a copy of the config
 * whose routes, start-up step and admin panel are dropped: its collections,
 * the fields it adds to the accounts and its panel strings are kept.
 */
const withStays = async (
  payloadConfig: Config,
  resolved: ResolvedReservationOptions,
  disabled: boolean,
): Promise<Config> => {
  const usersHad = topLevelNames(payloadConfig, resolved.slugs.users)
  const reserve = stays(resolved, payloadConfig, disabled)
  let reserved: Config
  if (disabled) {
    const { collections, i18n } = await reserve({
      ...payloadConfig,
      admin: undefined,
      endpoints: [],
      onInit: undefined,
    })
    reserved = {
      ...payloadConfig,
      collections: (collections ?? []).map((collection) =>
        collection.slug in STAY_OVERRIDES ? inert(collection) : collection,
      ),
      i18n,
    }
  } else {
    reserved = await reserve(payloadConfig)
  }
  const added = withoutReserveFields(
    withoutReserveWrites(await withStayOverrides(reserved, resolved.overrides)),
    { users: resolved.slugs.users, usersHad },
  )
  return {
    ...added,
    collections: staffOnlyAuthorshipOf(
      added.collections,
      [RESERVATIONS_SLUG],
      BOOKING_STAFF,
    ),
  }
}

/**
 * The hooks after a write that a disabled plugin keeps: each restamps only
 * the plugin's own rows. The others mail, charge, queue a job or give a
 * waitlisted guest a place.
 */
const KEPT_WHEN_DISABLED: ReadonlySet<unknown> = new Set([
  followRoomLocation,
  stampRegistrationPublicId,
])

/**
 * Returns one of the plugin's collections as a disabled plugin adds it: no
 * endpoint, each panel that acts through one hidden, and only the hooks
 * after a write in `KEPT_WHEN_DISABLED`. The hooks before a write and on a
 * read stay: they keep a row valid and hide what a reader may not see.
 */
const inert = (collection: CollectionConfig): CollectionConfig => ({
  ...collection,
  endpoints: [],
  fields: collection.fields.map((field) =>
    field.type === 'ui'
      ? { ...field, admin: { ...field.admin, disabled: true } }
      : field,
  ),
  hooks: {
    ...collection.hooks,
    afterChange: collection.hooks?.afterChange?.filter((hook) =>
      KEPT_WHEN_DISABLED.has(hook),
    ),
    afterDelete: collection.hooks?.afterDelete?.filter((hook) =>
      KEPT_WHEN_DISABLED.has(hook),
    ),
  },
})

/**
 * Returns a task as a disabled plugin keeps it: registered, and doing
 * nothing, so a job queued before the plugin was disabled sends no mail
 * and changes no booking.
 */
const inertTask = (task: TaskConfig): TaskConfig => ({
  ...task,
  handler: () => ({ output: {} }),
})

/** Who reads a booking's authorship stamps: staff who keep or coordinate bookings. */
const BOOKING_STAFF = canFieldLevel('manageBookings', 'coordinateEventsAt')

/** The names of a collection's top-level fields that hold data. */
const topLevelNames = (config: Config, slug: string): Set<string> =>
  new Set(
    (
      config.collections?.find((collection) => collection.slug === slug)
        ?.fields ?? []
    )
      .filter(fieldAffectsData)
      .map((field) => field.name),
  )

/**
 * Removes fields `payload-reserve` adds that nothing here reads: a free-text
 * `phone` and `notes` on every account (where the account had neither), which
 * erasure and the phones list do not reach, and the reservations'
 * `cancellationToken`, which no mounted route redeems.
 */
const withoutReserveFields = (
  config: Config,
  { users, usersHad }: { users: string; usersHad: Set<string> },
): Config => ({
  ...config,
  collections: (config.collections ?? []).map((collection) => {
    const strip =
      collection.slug === users
        ? ['phone', 'notes'].filter((name) => !usersHad.has(name))
        : collection.slug === RESERVATIONS_SLUG
          ? ['cancellationToken']
          : []
    return strip.length === 0
      ? collection
      : {
          ...collection,
          fields: collection.fields.filter(
            (field) => !fieldAffectsData(field) || !strip.includes(field.name),
          ),
        }
  }),
})

/** The site's override of each collection the stays plugin builds, by its slug. */
const STAY_OVERRIDES: Record<
  string,
  keyof ResolvedReservationOptions['overrides']
> = {
  [RESERVATIONS_SLUG as string]: 'reservations',
  [STAY_ROOMS_SLUG as string]: 'stayRooms',
  [STAY_SCHEDULES_SLUG as string]: 'schedules',
  [STAY_TYPES_SLUG as string]: 'stayTypes',
}

/** The stays plugin's collections as the site's overrides return them. */
const withStayOverrides = async (
  config: Config,
  overrides: ResolvedReservationOptions['overrides'],
): Promise<Config> => ({
  ...config,
  collections: await Promise.all(
    (config.collections ?? []).map((collection) =>
      withOverride(
        'reservation',
        collection,
        collection.slug in STAY_OVERRIDES
          ? overrides[STAY_OVERRIDES[collection.slug]!]
          : undefined,
      ),
    ),
  ),
})

/**
 * `payload-reserve`'s public routes that write a stay. A stay is asked for
 * through the module's request (`/api/reservations/request`), which quotes
 * the price, checks the party and freezes the waiver, and is changed and
 * cancelled through the collection and its hooks. The plugin's booking,
 * cancelling and slot-holding routes write with the Local API's full
 * access, past all of that, so they are not mounted; the plugin has no
 * option to leave them out. Its read routes (availability, slots, the
 * admin's customer search) stay.
 */
const RESERVE_WRITE_PATHS = new Set([
  '/reserve/book',
  '/reserve/cancel',
  '/reserve/hold',
  '/reserve/hold/release',
])

const withoutReserveWrites = (config: Config): Config => ({
  ...config,
  endpoints: (config.endpoints ?? []).filter(
    (endpoint) => !RESERVE_WRITE_PATHS.has(endpoint.path),
  ),
})

/**
 * The site's collections the plugin points at must be in the config when it
 * runs: under Pravaha `pravaha()` adds both before it; another site lists
 * its own, or names them in `slugs`. The location plugin is a dependency
 * and its collection is named by it.
 */
const requireAppCollections = (
  payloadConfig: Config,
  { slugs }: ResolvedReservationOptions,
) => {
  const present = new Set((payloadConfig.collections ?? []).map((c) => c.slug))
  // The posts and albums are optional: an event is named by them only
  // where they are there; so are the legal documents, without which no
  // waiver is asked.
  for (const [role, slug] of Object.entries({
    media: slugs.media,
    users: slugs.users,
  })) {
    if (present.has(slug)) continue
    throw new Error(
      `reservation: the ${role} collection "${slug}" is not in the config. List the plugin after the one that adds it, or name the app's collection in the "slugs.${role}" option.`,
    )
  }
}

/** The post kind "Write the report" starts. */
const REPORT_KIND = 'report'

/** The plugin's own "Write the report" button. */
const WRITE_REPORT = '@pravahaone/payload-reservation/client#WriteReport'

/**
 * Returns whether a field's component is the plugin's own button, not the
 * app's.
 */
const ownWriteReport = (component: unknown): boolean =>
  component === undefined ||
  component === WRITE_REPORT ||
  (typeof component === 'object' &&
    component !== null &&
    (component as { path?: unknown }).path === WRITE_REPORT)

/**
 * Configures the "Write the report" button on events, which starts a post of
 * the report kind: kept only where the content plugin runs and its posts have
 * that kind, and filling the post's location only where posts have one.
 */
export const fitWriteReport = (
  payloadConfig: Config,
  { slugs }: ResolvedReservationOptions,
  content: boolean,
) => {
  const posts = payloadConfig.collections?.find(
    ({ slug }) => slug === slugs.posts,
  )
  const kinds = (posts?.custom as undefined | { kinds?: { value: string }[] })
    ?.kinds
  const reports =
    content && Boolean(kinds?.some((kind) => kind.value === REPORT_KIND))
  const location = Boolean(
    posts?.fields.some(
      (field) => fieldAffectsData(field) && field.name === 'location',
    ),
  )
  payloadConfig.collections = payloadConfig.collections?.map((collection) =>
    collection.slug !== EVENTS_SLUG
      ? collection
      : {
          ...collection,
          fields: collection.fields.flatMap((field) =>
            fieldAffectsData(field) ||
            field.type !== 'ui' ||
            field.name !== 'writeReport'
              ? [field]
              : reports
                ? [
                    // A component the app's override set is left as it is.
                    ownWriteReport(field.admin?.components?.Field)
                      ? {
                          ...field,
                          admin: {
                            ...field.admin,
                            components: {
                              ...field.admin?.components,
                              Field: {
                                clientProps: { location, posts: slugs.posts },
                                path: WRITE_REPORT,
                              },
                            },
                          },
                        }
                      : field,
                  ]
                : [],
          ),
        },
  )
}

/**
 * Adds the `event` field to the content plugin's posts and albums, so a post
 * may name an event (a report of it, a story ahead of it) and an album may hold
 * its photos. An event's page lists what names it.
 */
const addEventField = (
  payloadConfig: Config,
  { slugs: { albums, posts } }: ResolvedReservationOptions,
) => {
  payloadConfig.collections = payloadConfig.collections?.map((collection) =>
    collection.slug === posts || collection.slug === albums
      ? { ...collection, fields: [...collection.fields, eventField()] }
      : collection,
  )
}
