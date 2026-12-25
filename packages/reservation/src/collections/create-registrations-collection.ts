import type { CollectionConfig, Condition, Field } from 'payload'

import { DAY } from '@pravahaone/payload-fields/day'
import { validateWholeAmount } from '@pravahaone/payload-payment'
import { assertNoStaleSave } from '@pravahaone/shared/payload'

import {
  canReadBookingInternals,
  createRegistrationAccess,
} from '../access/predicates'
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
import { getRegistrationStatusOptions } from '../fields/options'
import { paymentField } from '../fields/payment'
import { waiverAcceptanceField } from '../fields/waiver'
import { assertMemberOnlyCancels } from '../hooks/assert-member-only-cancels'
import {
  assertCanConfirmRegistration,
  assertCanCreateRegistration,
  lockEventBeforeRow,
  assertPlacementUnchanged,
} from '../hooks/assert-placement-unchanged'
import { assertValidPartyLinks } from '../hooks/assert-valid-party-links'
import { assertWithinSelfServiceWindow } from '../hooks/assert-within-self-service-window'
import {
  expireCheckoutOnCancel,
  expireCheckoutOnDelete,
} from '../hooks/expire-checkout-on-cancel'
import { ensureOneOccupant, setBookedBy } from '../hooks/hosted-guest'
import { lockEventOnRelease, promoteWaitlist } from '../hooks/promote-waitlist'
import { assertCanDeleteBooking } from '../hooks/refuse-deleting-paid'
import { resolveRegistrationDeadlineHours } from '../hooks/resolve-deadline'
import { sendLinkedGuestNotices } from '../hooks/send-linked-guest-notices'
import {
  sendRegistrationNotices,
  sendStaffCancellationNotice,
} from '../hooks/send-registration-notices'
import { setAttended } from '../hooks/set-attended'
import { setGuestCount } from '../hooks/set-guest-count'
import { setOverride } from '../hooks/set-override'
import { setPaymentStatus } from '../hooks/set-payment-status'
import { setRegistrationSpan } from '../hooks/set-registration-span'
import {
  setCheckInCode,
  setRegistrationPublicId,
} from '../hooks/set-ticket-codes'
import { setWaiverAcceptance } from '../hooks/set-waiver-acceptance'
import { settleReportWhenPaid } from '../hooks/settle-report-when-paid'
import { syncLinkedStay } from '../hooks/sync-linked-stay'
import type { ResolvedReservationOptions } from '../options'
import { createLinkedBookingsExport } from '../server/linked-view'
import { computeTicketCode } from '../server/ticket-code'
import { EVENTS_SLUG, RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/** Shows a session's days, which an all-day one alone has. */
const hasDays: Condition = (_data, siblingData) =>
  Boolean(siblingData?.firstDay)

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
            validate: validateWholeAmount,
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
  // Set by the plugin when the bed is booked. It decides which stay a
  // cancellation frees and a party change is copied to, so no request sets it.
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
 * Returns the `registrations` collection: one person's registration for one
 * event, with the sessions attended, the party and a status. One per account
 * per event, held by a unique index; a cancelled one is reopened by the next
 * request and keeps its first date.
 *
 * The request endpoint sets `confirmed` or `waitlisted` under a lock on the
 * event, and a cancellation promotes the waitlist, oldest first where the party
 * fits. A member may change their party and cancel before the self-service
 * deadline; everything else is staff's, and confirming over capacity needs a
 * reason.
 *
 * A registration that asks for a bed at an event offering one gets a linked
 * stay once confirmed, which follows the registration's cancellation and party.
 * One that staff hold for a visiting guest names the guest instead of a member.
 */
export const createRegistrationsCollection = ({
  country,
  currency,
  genders,
  links,
  ageOfMajority,
  slugMap: slugs,
  stays,
  waivers,
}: ResolvedReservationOptions): CollectionConfig => ({
  slug: REGISTRATIONS_SLUG,
  // The check-in desk reads registrations through its own endpoints, never
  // through this collection's access.
  access: createRegistrationAccess('customer'),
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
      assertNoStaleSave((req) =>
        req.t('reservation:registrations.changedSinceOpened' as never),
      ),
    ],
    beforeValidate: [
      setBookedBy,
      ensureOneOccupant,
      assertCanCreateRegistration,
      assertCanConfirmRegistration,
      setGuestCount,
      setRegistrationSpan,
    ],
    beforeChange: [
      assertMemberOnlyCancels,
      assertValidPartyLinks,
      assertPlacementUnchanged,
      assertWithinSelfServiceWindow({
        resolveDeadlineHours: resolveRegistrationDeadlineHours,
      }),
      setPaymentStatus,
      ...(waivers ? [setWaiverAcceptance] : []),
      setCheckInCode,
      setOverride,
      setAttended,
      lockEventOnRelease,
    ],
    afterChange: [
      expireCheckoutOnCancel,
      ...(stays ? [syncLinkedStay] : []),
      sendRegistrationNotices(links),
      sendLinkedGuestNotices(REGISTRATIONS_SLUG),
      promoteWaitlist,
      sendStaffCancellationNotice,
      setRegistrationPublicId,
      settleReportWhenPaid,
    ],
    afterDelete: [expireCheckoutOnDelete],
    beforeDelete: [assertCanDeleteBooking],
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
    // The plugin sets the ticket's codes (`setCheckInCode`,
    // `setRegistrationPublicId`); a request sets neither.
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
      options: getRegistrationStatusOptions(),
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
        // Set on an all-day session alone.
        {
          type: 'row',
          fields: [
            {
              name: 'firstDay',
              type: 'date',
              admin: { ...DAY, condition: hasDays },
              label: tr('reservation:events.firstDay'),
            },
            {
              name: 'lastDay',
              type: 'date',
              admin: { ...DAY, condition: hasDays },
              label: tr('reservation:events.lastDay'),
            },
          ],
        },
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
      exportWith: createLinkedBookingsExport(REGISTRATIONS_SLUG),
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
        read: canReadBookingInternals,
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
      access: { read: canReadBookingInternals },
      admin: {
        description: tr('reservation:registrations.overrideReasonDescription'),
        readOnly: true,
      },
    },
    // Stamped by `setOverride` whenever the reason is recorded, never
    // written by a request.
    {
      name: 'override',
      type: 'group',
      access: {
        create: () => false,
        read: canReadBookingInternals,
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
