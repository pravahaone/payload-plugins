import type { CollectionConfig, Field } from 'payload'

import { wholeAmount } from '@pravahaone/payload-payment'
import { refuseStaleSaves } from '@pravahaone/shared/payload'

import { readsBookingInternals, registrationAccess } from '../access/predicates'
import {
  checkInEndpoint,
  checkInByCodeEndpoint,
  checkInPaymentEndpoint,
  checkInWaiverEndpoint,
  undoCheckInEndpoint,
} from '../endpoints/check-in'
import { registrationCheckoutEndpoint } from '../endpoints/checkout'
import { guestSuggestionsEndpoint } from '../endpoints/guest-suggestions'
import { linkedRegistrationsEndpoint } from '../endpoints/linked'
import { notRightRegistrationEndpoint } from '../endpoints/not-right'
import { approveRegistrationEndpoint } from '../endpoints/registration-approve'
import { changeRegistrationEndpoint } from '../endpoints/registration-change'
import { requestRegistrationEndpoint } from '../endpoints/registration-request'
import { vouchRegistrationEndpoint } from '../endpoints/registration-vouch'
import { ticketQrEndpoint } from '../endpoints/ticket-qr'
import {
  appleWalletEndpoint,
  googleWalletEndpoint,
  walletBadgeEndpoint,
  walletIconEndpoint,
} from '../endpoints/ticket-wallet'
import { cancelVisitorRegistrationEndpoint } from '../endpoints/visitor-registration'
import { walkInEndpoint } from '../endpoints/walk-in'
import { checkInsField } from '../fields/check-ins'
import { guestPartyField, requesterGenderField } from '../fields/guest-party'
import { bookedByField, hostedGuestField } from '../fields/hosted-guest'
import { registrationStatusOptions } from '../fields/options'
import { paymentField } from '../fields/payment'
import { waiverAcceptanceField } from '../fields/waiver'
import { checkPartyLinks } from '../hooks/check-party-links'
import { deriveAttended } from '../hooks/derive-attended'
import { deriveGuestCount } from '../hooks/derive-guest-count'
import { derivePaymentStatus } from '../hooks/derive-payment-status'
import { enforceCancellationWindow } from '../hooks/enforce-cancellation-window'
import {
  expireCheckoutOnCancel,
  expireCheckoutOnDelete,
} from '../hooks/expire-checkout-on-cancel'
import { enforceOccupant, stampBookedBy } from '../hooks/hosted-guest'
import { linkedStayFollows } from '../hooks/linked-stay-follows'
import {
  holdConfirmToCapacity,
  holdCreateToPlacement,
  lockEventBeforeRow,
  lockPlacement,
} from '../hooks/lock-placement'
import { memberEditsOnly } from '../hooks/member-edits-only'
import {
  notifyRegistration,
  notifyStaffOfCancellation,
} from '../hooks/notify-registration'
import { lockEventOnRelease, promoteWaitlist } from '../hooks/promote-waitlist'
import { refuseDeletingPaidBooking } from '../hooks/refuse-deleting-paid'
import { settleReportWhenPaid } from '../hooks/report-ends-when-paid'
import { resolveRegistrationDeadlineHours } from '../hooks/resolve-deadline'
import { spanSessions } from '../hooks/span-sessions'
import { stampOverride } from '../hooks/stamp-override'
import { stampWaiverAcceptance } from '../hooks/stamp-waiver-acceptance'
import { tellLinkedGuests } from '../hooks/tell-linked-guests'
import { stampCheckInCode, stampRegistrationPublicId } from '../hooks/ticket'
import type { ResolvedReservationOptions } from '../options'
import { linkedBookingsForExport } from '../server/linked-view'
import { computeTicketCode } from '../server/ticket-code'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/** A party member's request for a bed, where the plugin offers stays. */
const NEEDS_BED: Field = {
  name: 'needsBed',
  type: 'checkbox',
  defaultValue: false,
  admin: {
    description: tr('reservation:registrations.needsBedDescription'),
  },
}

/** What a registration asks for by way of a bed, and the stay it was given. */
const LODGING_FIELDS: Field[] = [
  {
    name: 'lodging',
    type: 'group',
    admin: {
      description: tr('reservation:registrations.lodgingDescription'),
    },
    fields: [
      { name: 'requested', type: 'checkbox', defaultValue: false },
      {
        type: 'row',
        fields: [
          { name: 'checkIn', type: 'date' },
          { name: 'checkOut', type: 'date' },
          {
            name: 'chosenAmount',
            type: 'number',
            validate: wholeAmount,
            min: 0,
            admin: {
              description: tr(
                'reservation:registrations.chosenAmountDescription',
              ),
            },
          },
        ],
      },
    ],
  },
  // Set by the module when the bed is booked: the link decides which stay
  // a cancellation frees and which a party change is copied to, so no
  // request moves it, as no request moves the stay's link back.
  {
    name: 'reservation',
    type: 'relationship',
    relationTo: RESERVATIONS_SLUG,
    access: { create: () => false, update: () => false },
    admin: {
      description: tr('reservation:registrations.reservationDescription'),
      readOnly: true,
    },
  },
]

/**
 * One member's registration for one event: the sessions attended, the
 * party, and a status. One per account per event, held by a unique index,
 * so a person cannot hold seats under two registrations; a cancelled one
 * is reopened by the next request. Seats are counted per session across
 * the registrations that hold them; the request endpoint decides
 * `confirmed` or `waitlisted` under a lock on the event, and a
 * cancellation promotes the waitlist, oldest first where the party fits
 * (a reopened registration keeps its first date). A member may
 * change their party and cancel, outside the self-service deadline;
 * everything else is staff's, and confirming over capacity needs a
 * reason. A registration that asked for a bed at an event offering one
 * gets a linked stay reservation once confirmed; the two are one booking
 * to the member, and the stay follows the registration's cancellation
 * and party. A registration staff hold for a visiting guest carries the
 * guest instead of a member. It exists only with
 * the event's waiver accepted, and records what was accepted; its ticket code is derived from its id and its desk code
 * chosen at creation. Who arrived is a row per person per
 * session, written by the desk, and money taken at the desk
 * is recorded on the payment.
 */
export const registrations = ({
  country,
  currency,
  genders,
  links,
  ageOfMajority,
  slugs,
  stays,
  waivers,
}: ResolvedReservationOptions): CollectionConfig => ({
  slug: REGISTRATIONS_SLUG,
  // Its owner, or whoever looks after bookings. The desk reads a
  // registration from its own pages and never through this collection.
  access: registrationAccess('customer'),
  admin: {
    defaultColumns: ['event', 'customer', 'guestCount', 'status', 'startTime'],
    description: tr('reservation:registrations.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'id',
  },
  endpoints: [
    requestRegistrationEndpoint,
    guestSuggestionsEndpoint,
    walkInEndpoint,
    approveRegistrationEndpoint,
    vouchRegistrationEndpoint,
    changeRegistrationEndpoint,
    notRightRegistrationEndpoint,
    linkedRegistrationsEndpoint,
    cancelVisitorRegistrationEndpoint,
    registrationCheckoutEndpoint,
    ticketQrEndpoint,
    appleWalletEndpoint,
    googleWalletEndpoint,
    walletIconEndpoint,
    walletBadgeEndpoint,
    checkInByCodeEndpoint,
    checkInEndpoint,
    undoCheckInEndpoint,
    checkInPaymentEndpoint,
    checkInWaiverEndpoint,
  ],
  hooks: {
    // A save from a form opened before a payment, a check-in or a
    // cancellation changed the registration would write the old one back.
    beforeOperation: [
      lockEventBeforeRow,
      refuseStaleSaves((req) =>
        req.t('reservation:registrations.changedSinceOpened' as never),
      ),
    ],
    beforeValidate: [
      stampBookedBy,
      enforceOccupant,
      holdCreateToPlacement,
      holdConfirmToCapacity,
      deriveGuestCount,
      spanSessions,
    ],
    beforeChange: [
      memberEditsOnly,
      checkPartyLinks,
      lockPlacement,
      enforceCancellationWindow({
        resolveDeadlineHours: resolveRegistrationDeadlineHours,
      }),
      derivePaymentStatus,
      ...(waivers ? [stampWaiverAcceptance] : []),
      stampCheckInCode,
      stampOverride,
      deriveAttended,
      lockEventOnRelease,
    ],
    afterChange: [
      expireCheckoutOnCancel,
      ...(stays ? [linkedStayFollows] : []),
      notifyRegistration(links),
      tellLinkedGuests(REGISTRATIONS_SLUG),
      promoteWaitlist,
      notifyStaffOfCancellation,
      stampRegistrationPublicId,
      settleReportWhenPaid,
    ],
    afterDelete: [expireCheckoutOnDelete],
    beforeDelete: [refuseDeletingPaidBooking],
  },
  indexes: [
    { fields: ['event', 'customer'], unique: true },
    { fields: ['event', 'checkInCode'], unique: true },
  ],
  // A registration is a record, not content: no drafts, no history.
  versions: false,
  fields: [
    {
      name: 'event',
      type: 'relationship',
      relationTo: EVENTS_SLUG,
      required: true,
      index: true,
    },
    {
      name: 'customer',
      type: 'relationship',
      relationTo: slugs.users,
      index: true,
      label: tr('reservation:registrations.customerLabel'),
      admin: {
        description: tr('reservation:registrations.customerDescription'),
      },
    },
    hostedGuestField(() => country),
    bookedByField(slugs.users),
    // The ticket's codes are the module's (`stampCheckInCode`,
    // `stampRegistrationPublicId`); a request names neither.
    {
      type: 'row',
      fields: [
        {
          name: 'publicId',
          type: 'text',
          index: true,
          access: { create: () => false, update: () => false },
          admin: {
            description: tr('reservation:registrations.publicIdDescription'),
            readOnly: true,
          },
        },
        {
          name: 'checkInCode',
          type: 'text',
          label: tr('reservation:registrations.checkInCodeLabel'),
          index: true,
          access: { create: () => false, update: () => false },
          admin: {
            description: tr('reservation:registrations.checkInCodeDescription'),
            readOnly: true,
          },
        },
      ],
    },
    {
      name: 'ticketCode',
      type: 'text',
      virtual: true,
      hooks: {
        afterRead: [
          ({ data, req }) =>
            data?.id ? computeTicketCode(req.payload.secret, data.id) : null,
        ],
      },
      admin: {
        description: tr('reservation:registrations.ticketCodeDescription'),
        readOnly: true,
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: registrationStatusOptions(),
      index: true,
    },
    {
      name: 'sessions',
      type: 'array',
      required: true,
      minRows: 1,
      admin: {
        description: tr('reservation:registrations.sessionsDescription'),
      },
      fields: [
        {
          name: 'session',
          type: 'text',
          required: true,
          index: true,
          admin: {
            description: tr('reservation:registrations.sessionDescription'),
          },
        },
        { name: 'label', type: 'text' },
        {
          type: 'row',
          fields: [
            { name: 'startTime', type: 'date', required: true },
            { name: 'endTime', type: 'date', required: true },
          ],
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'startTime',
          type: 'date',
          index: true,
          admin: {
            description: tr('reservation:registrations.startTimeDescription'),
            readOnly: true,
          },
        },
        {
          name: 'endTime',
          type: 'date',
          admin: {
            description: tr('reservation:registrations.endTimeDescription'),
            readOnly: true,
          },
        },
      ],
    },
    guestPartyField({
      ageOfMajority,
      exportWith: linkedBookingsForExport(REGISTRATIONS_SLUG),
      genders,
      names: false,
      rowFields: stays ? [NEEDS_BED] : [],
      users: slugs.users,
    }),
    requesterGenderField(genders),
    {
      name: 'guestCount',
      type: 'number',
      admin: {
        description: tr('reservation:registrations.guestCountDescription'),
        readOnly: true,
      },
    },
    ...(stays ? LODGING_FIELDS : []),
    paymentField({ currency, users: slugs.users }),
    ...(waivers ? [waiverAcceptanceField(slugs.users)] : []),
    checkInsField(slugs.users),
    // Stamped by the reminder task when it queues the email, with access
    // overridden; a request sends none.
    {
      name: 'reminderSentAt',
      type: 'date',
      access: { create: () => false, update: () => false },
      admin: {
        description: tr('reservation:registrations.reminderSentAtDescription'),
        readOnly: true,
      },
    },
    {
      name: 'actions',
      type: 'ui',
      admin: {
        components: {
          Field:
            '@pravahaone/payload-reservation/client#RegistrationActionsPanel',
        },
      },
    },
    // Written by the vouch endpoint with access overridden, never by a
    // request.
    {
      name: 'vouch',
      type: 'group',
      access: {
        create: () => false,
        read: readsBookingInternals,
        update: () => false,
      },
      admin: {
        description: tr('reservation:registrations.vouchDescription'),
        readOnly: true,
      },
      fields: [
        {
          name: 'by',
          type: 'relationship',
          relationTo: slugs.users,
          // Who stood behind the registration, not whose it is.
          custom: { excludeFromRecordsRegistry: true },
        },
        { name: 'at', type: 'date' },
        { name: 'reason', type: 'text', maxLength: 240 },
      ],
    },
    {
      name: 'overrideReason',
      type: 'textarea',
      // Staff's own words, never shown to the guest.
      access: { read: readsBookingInternals },
      admin: {
        description: tr('reservation:registrations.overrideReasonDescription'),
        readOnly: true,
      },
    },
    // Stamped by `stampOverride` whenever the reason is recorded, never
    // written by a request.
    {
      name: 'override',
      type: 'group',
      access: {
        create: () => false,
        read: readsBookingInternals,
        update: () => false,
      },
      admin: {
        condition: (data) => Boolean(data?.overrideReason),
        description: tr('reservation:registrations.overrideDescription'),
        readOnly: true,
      },
      fields: [
        {
          name: 'by',
          type: 'relationship',
          relationTo: slugs.users,
          // Who acted, not whose the registration is.
          custom: { excludeFromRecordsRegistry: true },
        },
        { name: 'at', type: 'date' },
        {
          name: 'seats',
          type: 'array',
          fields: [
            { name: 'session', type: 'text' },
            { name: 'label', type: 'text' },
            { name: 'held', type: 'number' },
            { name: 'capacity', type: 'number' },
          ],
        },
      ],
    },
  ],
})
