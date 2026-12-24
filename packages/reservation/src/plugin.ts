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
  validateWholeAmount,
  PAYMENT_PLUGIN_SLUG,
  registerAllocationTargets,
  registerRefunds,
} from '@pravahaone/payload-payment'
import { registerStripeWebhooks } from '@pravahaone/payload-payment/stripe'
import { getSiteCountry } from '@pravahaone/shared'
import {
  mergeTranslations,
  PLUGIN_ORDER,
  assertNoStaleSave,
  assertCollectionsPresent,
  assertPermissionsGiven,
  assertRecipientsGiven,
  restrictAuthorshipToStaff,
  restrictPluginAuthorshipToStaff,
  warnWithoutTransactions,
  applyCollectionOverride,
} from '@pravahaone/shared/payload'

import {
  canAllocateStay,
  can,
  canFieldLevel,
  canCreateStay,
  canReadBookingInternals,
  canAccessStays,
  createStaySetupAccess,
} from './access/predicates'
import { createEventsCollection } from './collections/create-events-collection'
import { createRegistrationsCollection } from './collections/create-registrations-collection'
import { createWaiverSnapshotsCollection } from './collections/create-waiver-snapshots-collection'
import { reservationCheckoutEndpoint } from './endpoints/checkout'
import { linkedStaysEndpoint } from './endpoints/linked'
import { notRightStayEndpoint } from './endpoints/not-right'
import { requestReservationEndpoint } from './endpoints/request-reservation'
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
import { getStayPurposeOptions } from './fields/options'
import { paymentField } from './fields/payment'
import { pricingField } from './fields/pricing'
import { stayCheckInStampFields } from './fields/stay-check-in'
import {
  waiverField,
  waiverRuleField,
  waiverSnapshotLinkField,
} from './fields/waiver'
import { assertCanConfirmStay } from './hooks/assert-can-confirm-stay'
import { assertNoEventsAtLocation } from './hooks/assert-no-events-at-location'
import { assertNoUpcomingStays } from './hooks/assert-no-upcoming-stays'
import { assertValidPartyLinks } from './hooks/assert-valid-party-links'
import { assertWithinEditWindow } from './hooks/assert-within-edit-window'
import { assertWithinSelfServiceWindow } from './hooks/assert-within-self-service-window'
import { clearLinksOnErasure } from './hooks/clear-links-on-erasure'
import {
  expireCheckoutOnCancel,
  expireCheckoutOnDelete,
} from './hooks/expire-checkout-on-cancel'
import {
  ensureOneOccupant,
  setBookedBy,
  setWaiverAcceptedBy,
} from './hooks/hosted-guest'
import { queueSessionTimezoneSync } from './hooks/queue-session-timezone-sync'
import { assertCanDeleteBooking } from './hooks/refuse-deleting-paid'
import { requoteStay } from './hooks/requote-stay'
import { resolveStayDeadlineHours } from './hooks/resolve-deadline'
import { sendLinkedGuestNotices } from './hooks/send-linked-guest-notices'
import { sendStayCancelledNotice } from './hooks/send-stay-cancelled-notice'
import { sendStayChangedNotice } from './hooks/send-stay-changed-notice'
import { sendStayConfirmedNotice } from './hooks/send-stay-confirmed-notice'
import { setCheckOut } from './hooks/set-check-out'
import { setGuestCount } from './hooks/set-guest-count'
import { setPaymentStatus } from './hooks/set-payment-status'
import { setStayLocation } from './hooks/set-stay-location'
import { setRegistrationPublicId } from './hooks/set-ticket-codes'
import { setWaiverAcceptedAt } from './hooks/set-waiver-accepted-at'
import { settleReportWhenPaid } from './hooks/settle-report-when-paid'
import { syncStayLocations } from './hooks/sync-stay-locations'
import { bookLinkedStayTask } from './jobs/book-linked-stay-task'
import {
  cancelLapsedStayTask,
  queueStayLapse,
} from './jobs/cancel-lapsed-stay-task'
import { cancelWithEventTask } from './jobs/cancel-with-event'
import { clearGuestContactTask } from './jobs/clear-guest-contact'
import { expireCheckoutTask } from './jobs/expire-checkout'
import { remindPaymentTask } from './jobs/remind-payment'
import { remindRegistrationTask } from './jobs/remind-registration-task'
import { syncEventTimezonesTask } from './jobs/sync-event-timezones-task'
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
import { createLinkedBookingsExport } from './server/linked-view'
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
  { country, slugMap: slugs, waivers }: ResolvedReservationOptions,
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
 * Adds the hooks that keep a location's events: one moves them when its
 * `timezone` is corrected, one refuses to delete the location while an
 * event names it.
 */
const followLocationEvents = (payloadConfig: Config): void => {
  payloadConfig.collections = (payloadConfig.collections ?? []).map(
    (collection) =>
      collection.slug === LOCATIONS_SLUG
        ? {
            ...collection,
            hooks: {
              ...collection.hooks,
              afterChange: [
                ...(collection.hooks?.afterChange ?? []),
                queueSessionTimezoneSync,
              ],
              beforeDelete: [
                ...(collection.hooks?.beforeDelete ?? []),
                assertNoEventsAtLocation,
              ],
            },
          }
        : collection,
  )
}

/**
 * The access of stay types, rooms and schedules: read by whoever works with
 * stays, changed by whoever sets them up.
 */
const setupAccess = createStaySetupAccess('manageStaySetup', [
  'manageBookings',
  'coordinateStaysAt',
])

const MINUTES_PER_DAY = 24 * 60

/**
 * Returns a stay type's field with its length always `flexible`, so a stay ends
 * when its guest said it would, between the type's `duration` (the shortest
 * stay, a night by default) and the longest stay. A `fixed` type would replace
 * the guest's departure with its own length, and a `full-day` one would end the
 * stay the day it began.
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
      defaultValue: MINUTES_PER_DAY,
      admin: {
        ...field.admin,
        description: tr('reservation:stays.stayTypeDurationDescription'),
      },
    }
  }
  return field
}

/**
 * Returns `payload-reserve` configured for stays: rooms are resources, stay
 * types are services and a stay is a reservation, with its availability,
 * conflict detection and statuses used as they are. This plugin adds the
 * party the count comes from, the purpose and travel details, the waiver, the
 * assigned coordinator, the request endpoint, and the hooks that decide who
 * may confirm and when a guest may still change or cancel. Its notice period
 * is 0, so this plugin's per-booking deadline applies.
 *
 * Every override's `fields` spreads `payload-reserve`'s defaults first, since
 * the function returns the whole field list.
 */
const stays = (
  {
    access,
    country,
    currency,
    genders,
    donationsWithBookings,
    ageOfMajority,
    slugMap: slugs,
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
    // A visitor with no account may request a stay as the guest they name; a
    // stay type that takes none sets its own `allowGuestBooking`.
    allowGuestBooking: true,
    cancellationNoticePeriod: 0,
    // A disabled plugin shows no calendar and no field that calls the
    // routes of `payload-reserve`, which it does not mount.
    ...(disabled && {
      components: {
        availabilityOverview: false,
        availabilityTimeField: false,
        calendarView: false,
        customerField: false,
        dashboardWidget: false,
      },
    }),
    // A schedule holds a booking to one day's hours, which a stay of nights
    // never fits, so a room's schedule does not limit stays.
    enforceSchedule: false,
    // A stay may be placed in a room that does not list its type when none
    // that does is free; the coordinator sets room and type on confirming
    // (`placeStay`).
    enforceServiceMatch: false,
    // A stay keeps the departure its guest asked for (every stay type is
    // flexible, below), up to the longest stay.
    maxFlexibleDuration: LONGEST_STAY_NIGHTS * MINUTES_PER_DAY,
    slugs: {
      resources: STAY_ROOMS_SLUG,
      schedules: STAY_SCHEDULES_SLUG,
      services: STAY_TYPES_SLUG,
      reservations: RESERVATIONS_SLUG,
    },
    // Staff for `payload-reserve`, whose users have no role field: whoever
    // manages bookings or coordinates stays. It lets them change a stay's
    // status; `assertCanConfirmStay` and the collection's access decide which
    // stays and which changes. It passes only the user, so a permission gets
    // a request whose `payload` holds only the config.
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
    // The admin calendar's days are in the app's default zone; a stay's own
    // nights are in its house's zone (`placeStay`, the request form).
    timezone: payloadConfig.admin?.timezones?.defaultTimezone ?? 'UTC',
    userCollection: slugs.users,
    access: {
      // A guest linked in a stay's party reads their view through
      // `GET /api/reservations/linked`, not this access.
      reservations: {
        create: canCreateStay,
        delete: can('manageBookings'),
        read: canAccessStays,
        update: canAccessStays,
      },
      // A coordinator reads the rooms to assign one.
      resources: setupAccess,
      schedules: setupAccess,
      services: setupAccess,
    },
    // `payload-reserve` turns authorship off on its collections; people edit
    // these, so each keeps it.
    collectionOverrides: {
      resources: {
        authorship: true,
        hooks: { afterChange: [syncStayLocations] },
        fields: ({ defaultFields }) => [
          ...defaultFields,
          // Each physical room is its own resource; allocating a room is a
          // coordinator choosing the one a stay points at.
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
            donationsWithBookings,
            nights: true,
          }),
          {
            name: 'nightValue',
            type: 'number',
            validate: validateWholeAmount,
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
            // Staff set the room and the stay type; Payload drops a guest's
            // write of either. The guest may change the dates and the party
            // before the deadline, and the stay is quoted again
            // (`requoteStay`).
            if (field.name === 'resource' || field.name === 'service') {
              return {
                ...field,
                access: {
                  ...field.access,
                  create: canAllocateStay,
                  update: canAllocateStay,
                },
              } as Field
            }
            // Extra rooms and slots of `payload-reserve`: this plugin books
            // one room per stay, and each would hold a room.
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
            // The guest group of `payload-reserve` holds the hosted guest: its
            // name, email and phone, plus the fields of every hosted booking.
            if (field.name === 'guest' && field.type === 'group') {
              return {
                ...field,
                admin: {
                  ...field.admin,
                  description: tr('reservation:stays.guestDescription'),
                },
                fields: [
                  ...field.fields.map((guestField) =>
                    fieldAffectsData(guestField) && guestField.name === 'email'
                      ? ({
                          ...guestField,
                          admin: {
                            ...guestField.admin,
                            description: tr(
                              'reservation:hostedGuest.emailDescription',
                            ),
                          },
                        } as Field)
                      : guestField,
                  ),
                  ...hostedGuestRows(() => country),
                ],
              }
            }
            return field
          }),
          // Where the stay is, for whoever may read it, since only staff read
          // the room. Set by `setStayLocation` from the room.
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
            exportWith: createLinkedBookingsExport(RESERVATIONS_SLUG),
            genders,
            names: true,
            users: slugs.users,
          }),
          requesterGenderField(genders),
          {
            name: 'purpose',
            type: 'select',
            options: getStayPurposeOptions(),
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
                // Set by `setWaiverAcceptedAt` when the flag turns on; field
                // access drops a sent value before that hook runs.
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
                    read: canReadBookingInternals,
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
          linkedStaysEndpoint,
          stayHousesEndpoint,
          stayPricingEndpoint,
          ...STAY_CHECK_IN_ENDPOINTS,
        ],
        hooks: {
          // A save from a form opened before a payment, a check-in or a
          // cancellation changed the stay would write the old one back.
          beforeOperation: [
            assertNoStaleSave((req) =>
              req.t('reservation:stays.changedSinceOpened' as never),
            ),
          ],
          beforeChange: [
            assertValidPartyLinks,
            setStayLocation,
            setWaiverAcceptedAt,
            setWaiverAcceptedBy,
            assertWithinEditWindow({
              fields: GUEST_EDITABLE_DETAILS,
              resolveDeadlineHours: resolveStayDeadlineHours,
            }),
            assertWithinSelfServiceWindow({
              resolveDeadlineHours: resolveStayDeadlineHours,
            }),
            requoteStay,
            setPaymentStatus,
            setCheckOut,
          ],
          beforeValidate: [
            setBookedBy,
            ensureOneOccupant,
            setGuestCount,
            assertCanConfirmStay,
          ],
          afterChange: [
            expireCheckoutOnCancel as never,
            queueStayLapse as never,
            sendStayConfirmedNotice as never,
            sendStayChangedNotice as never,
            sendStayCancelledNotice as never,
            settleReportWhenPaid as never,
            sendLinkedGuestNotices(RESERVATIONS_SLUG) as never,
          ],
          afterDelete: [expireCheckoutOnDelete as never],
          beforeDelete: [assertCanDeleteBooking],
        },
      },
    },
  })

/**
 * Returns the permissions the app must give: all of them with stays; without,
 * all but the stays-only ones, and not `manageLocations` where it has no
 * locations.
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

/** The slug the plugin registers under, by which an app finds it. */
export const RESERVATION_PLUGIN_SLUG = '@pravahaone/payload-reservation'

/** The slug of the donation plugin, which records a booking's donation. */
const DONATION_PLUGIN_SLUG = '@pravahaone/payload-donation'
const SEO_PLUGIN_SLUG = '@payloadcms/plugin-seo'
const CONTENT_PLUGIN_SLUG = '@pravahaone/payload-content'

declare module 'payload' {
  interface RegisteredPlugins {
    [RESERVATION_PLUGIN_SLUG]: ReservationOptions
  }
}

/**
 * The reservation plugin: events with sessions and registrations, and, with
 * `stays`, stays at locations on `payload-reserve`, booked by members with
 * accounts. The payment processor, the account's customer, the webhook route
 * and the payments inbox come from the payment plugin
 * (`@pravahaone/payload-payment`), which it requires; it throws at start-up
 * without it.
 *
 * It runs after the location plugin, whose collection it extends, and after
 * the content plugin where there is one, whose posts and albums may name an
 * event; and before the search and translation plugins
 * (`PLUGIN_ORDER.onPlaces`). Both are optional, read by slug and never
 * imported. The "Customer" labels of `payload-reserve` read "Member" in the
 * admin panel, since a guest is an account.
 *
 * @example
 * ```ts
 * plugins: [
 *   paymentPlugin({ ... }),
 *   reservationPlugin({
 *     access: {
 *       checkInGuestsAt: isStaff,
 *       coordinateEventsAt: isStaff,
 *       manageBookings: isAdmin,
 *       manageEvents: isAdmin,
 *     },
 *     notify: { bookings: () => ['bookings@example.org'] },
 *   }),
 * ]
 * ```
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
    // Locations come from the optional location plugin, read by slug; an app
    // without them has events with a venue, and no stays.
    const places = Boolean(
      payloadConfig.collections?.some(({ slug }) => slug === LOCATIONS_SLUG),
    )
    // An app without stays need not give the stays-only permissions.
    const staysOffered = options.stays === true
    assertPermissionsGiven(
      'reservation',
      selectPermissions(staysOffered, places),
      options.access,
    )
    assertRecipientsGiven(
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
        // The donation plugin records it; found by its slug, never imported.
        donationsWithBookings:
          options.donationsWithBookings ??
          Boolean((plugins as Record<string, unknown>)[DONATION_PLUGIN_SLUG]),
      }),
      country: getSiteCountry({ config: payloadConfig }) ?? 'US',
      places,
      // An event's `meta` tab holds plugin-seo's fields, where it runs.
      seo: Boolean((plugins as Record<string, unknown>)[SEO_PLUGIN_SLUG]),
    }
    // A waiver is one of the app's legal documents; an app without them asks
    // for none.
    resolved.waivers = Boolean(
      payloadConfig.collections?.some(
        ({ slug }) => slug === resolved.slugMap.legalDocuments,
      ),
    )
    reservationOptionsStore.remember(payloadConfig, resolved)
    // Posts, albums and legal documents are optional, so only these two are
    // required.
    assertCollectionsPresent('reservation', payloadConfig, {
      media: resolved.slugMap.media,
      users: resolved.slugMap.users,
    })
    const disabled = options.disabled === true
    const own = (collection: CollectionConfig) =>
      disabled ? inert(collection) : collection

    if (places) locationFields(payloadConfig, resolved)
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'reservation',
          own(createEventsCollection(resolved)),
          resolved.overrides.events,
        ),
      ),
      // A member may change their own registration, but only staff read who
      // created or last changed it.
      restrictAuthorshipToStaff(
        await applyCollectionOverride(
          'reservation',
          own(createRegistrationsCollection(resolved)),
          resolved.overrides.registrations,
        ),
        BOOKING_STAFF,
      ),
      ...(resolved.waivers
        ? [
            await applyCollectionOverride(
              'reservation',
              own(
                createWaiverSnapshotsCollection(
                  resolved.slugMap.legalDocuments,
                ),
              ),
              resolved.overrides.waiverSnapshots,
            ),
          ]
        : []),
    ]
    // A task's slug is a value in Payload's jobs table, and a scheduled one
    // adds its stats global, so a disabled plugin keeps its tasks; all do
    // nothing but the clearing of guests' contact details, still held.
    const tasks = [
      cancelWithEventTask,
      clearGuestContactTask,
      syncEventTimezonesTask,
      expireCheckoutTask,
      bookLinkedStayTask,
      remindRegistrationTask(resolved.links),
      remindPaymentTask(resolved.links),
      ...(resolved.stays ? [cancelLapsedStayTask] : []),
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
    configureWriteReportButton(payloadConfig, resolved, content)
    let config = payloadConfig
    if (resolved.stays) config = await withStays(config, resolved, disabled)
    // An account's erasure clears the party members that link to it, which a
    // disabled plugin still holds.
    config.collections = (config.collections ?? []).map((collection) =>
      collection.slug === resolved.slugMap.users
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

    // A row lock fails where no transaction opens; warned at start-up.
    const { onInit: earlier } = config
    config.onInit = async (payload) => {
      await earlier?.(payload)
      await warnWithoutTransactions(payload, 'reservation')
    }
    if (places) followLocationEvents(config)
    // The payment plugin's processor events, refunds, and payments inbox
    // targets for registrations and stays.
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
    // The accounts are the app's; this plugin refuses deleting one whose
    // stay still holds a room.
    if (resolved.stays) {
      config.collections = (config.collections ?? []).map((collection) =>
        collection.slug === resolved.slugMap.users
          ? {
              ...collection,
              hooks: {
                ...collection.hooks,
                beforeDelete: [
                  ...(collection.hooks?.beforeDelete ?? []),
                  assertNoUpcomingStays,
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
 * Adds the collections of `payload-reserve`, with this plugin's fields and the
 * app's overrides. When disabled, `payload-reserve` runs on a copy of the
 * config without routes, start-up step or admin panel, and only its
 * collections, the fields it adds to the accounts and its strings are kept.
 */
const withStays = async (
  payloadConfig: Config,
  resolved: ResolvedReservationOptions,
  disabled: boolean,
): Promise<Config> => {
  const usersHad = topLevelNames(payloadConfig, resolved.slugMap.users)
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
    { users: resolved.slugMap.users, usersHad },
  )
  return {
    ...added,
    collections: restrictPluginAuthorshipToStaff(
      added.collections,
      [RESERVATIONS_SLUG],
      BOOKING_STAFF,
    ),
  }
}

/**
 * The after-write hooks a disabled plugin keeps: each only updates the plugin's
 * own documents. The others send email, charge, queue a job or promote a
 * waitlisted guest.
 */
const KEPT_WHEN_DISABLED: ReadonlySet<unknown> = new Set([
  syncStayLocations,
  setRegistrationPublicId,
])

/**
 * Returns one of the plugin's collections as a disabled plugin adds it: no
 * endpoints, each panel that calls one hidden, and only the after-write hooks
 * in `KEPT_WHEN_DISABLED`. The before-write and read hooks stay: they keep a
 * document valid and hide what a reader may not see.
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
 * Returns a task as a disabled plugin keeps it: registered and doing nothing,
 * so a job queued before the plugin was disabled sends no email and changes no
 * booking.
 */
const inertTask = (task: TaskConfig): TaskConfig => ({
  ...task,
  handler: () => ({ output: {} }),
})

/**
 * Who reads a booking's authorship fields: staff who manage bookings or
 * coordinate events.
 */
const BOOKING_STAFF = canFieldLevel('manageBookings', 'coordinateEventsAt')

/** Returns the names of a collection's top-level fields that hold data. */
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

/**
 * The key in `overrides` of each collection `payload-reserve` builds, by its
 * slug.
 */
const STAY_OVERRIDES: Record<
  string,
  keyof ResolvedReservationOptions['overrides']
> = {
  [RESERVATIONS_SLUG as string]: 'reservations',
  [STAY_ROOMS_SLUG as string]: 'stayRooms',
  [STAY_SCHEDULES_SLUG as string]: 'schedules',
  [STAY_TYPES_SLUG as string]: 'stayTypes',
}

/** Applies the app's overrides to the collections `payload-reserve` builds. */
const withStayOverrides = async (
  config: Config,
  overrides: ResolvedReservationOptions['overrides'],
): Promise<Config> => ({
  ...config,
  collections: await Promise.all(
    (config.collections ?? []).map((collection) =>
      applyCollectionOverride(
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
 * The public routes of `payload-reserve` that write a stay, which are not
 * mounted. They write with the Local API's full access, past the request
 * endpoint (`/api/reservations/request`), which quotes the price, checks the
 * party and freezes the waiver, and past the collection's hooks; it has no
 * option to leave them out. Its read routes (availability, slots, the admin's
 * customer search) stay.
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

/** The post kind "Write the report" starts. */
const REPORT_KIND = 'report'

/** The import map path of the plugin's own "Write the report" button. */
const WRITE_REPORT = '@pravahaone/payload-reservation/client#WriteReportButton'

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
export const configureWriteReportButton = (
  payloadConfig: Config,
  { slugMap: slugs }: ResolvedReservationOptions,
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
  { slugMap: { albums, posts } }: ResolvedReservationOptions,
) => {
  payloadConfig.collections = payloadConfig.collections?.map((collection) =>
    collection.slug === posts || collection.slug === albums
      ? { ...collection, fields: [...collection.fields, eventField()] }
      : collection,
  )
}
