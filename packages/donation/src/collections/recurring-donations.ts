import type {
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import { wholeAmount } from '@pravahaone/payload-payment'
import { refuse, refuseStaleSaves } from '@pravahaone/shared/payload'

import { donationsAccess } from '../access/predicates'
import { createPortalEndpoint } from '../endpoints/create-portal'
import { ENDED_RECURRING_DONATION_STATUSES } from '../lib/recurring-status'
import type { ResolvedDonationOptions } from '../options'
import { groupLabel, tr } from '../translations/labels'
import { currencyOptions } from './currency'
import {
  defaultToMainLocation,
  donationLocationField,
} from './donation-location'
import { donationPartyFields, partyFromDonor } from './donation-party'
import { coveredFeeWithinAmount } from './donations'

/**
 * The `recurring-donations` collection: a recurring donation's state
 * at the processor (its status and the processor's ids), written by the
 * Stripe webhook and corrected by staff. Each charge is a document of
 * `donations`, as a one-time donation is. `processor` is a select so that a
 * second processor is an added option, not a schema change. Access is
 * {@link createDonationsAccess}'s, as for `donations`.
 */
export const recurringDonations = ({
  currency,
  places,
  slugs,
}: ResolvedDonationOptions): CollectionConfig => ({
  slug: 'recurring-donations',
  access: donationsAccess('donor'),
  admin: {
    defaultColumns: [
      'name',
      'email',
      'amount',
      'interval',
      'status',
      'processor',
    ],
    description: tr('donation:recurringDonations.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'email',
  },
  endpoints: [createPortalEndpoint],
  hooks: {
    // A save from a form opened before the processor changed the status
    // would write the old status back.
    beforeOperation: [
      refuseStaleSaves((req) =>
        req.t('donation:recurringDonations.changedSinceOpened' as never),
      ),
    ],
    beforeValidate: [
      partyFromDonor,
      ...(places ? [defaultToMainLocation] : []),
    ],
  },
  fields: [
    ...donationPartyFields(
      slugs.users,
      'donation:recurringDonations.donorDescription',
    ),
    ...(places ? [donationLocationField()] : []),
    {
      name: 'processor',
      type: 'select',
      required: true,
      defaultValue: 'stripe',
      options: [
        {
          label: tr('donation:recurringDonations.processorStripe'),
          value: 'stripe',
        },
      ],
      admin: {
        description: tr('donation:recurringDonations.processorDescription'),
      },
    },
    {
      name: 'processorReference',
      type: 'text',
      unique: true,
      index: true,
      admin: {
        description: tr(
          'donation:recurringDonations.processorReferenceDescription',
        ),
      },
    },
    {
      name: 'amount',
      type: 'number',
      validate: wholeAmount,
      required: true,
      min: 1,
      admin: {
        description: tr('donation:recurringDonations.amountDescription'),
        step: 1,
      },
    },
    {
      name: 'coveredFee',
      type: 'number',
      validate: coveredFeeWithinAmount,
      min: 0,
      admin: {
        description: tr('donation:recurringDonations.coveredFeeDescription'),
        step: 1,
      },
    },
    {
      name: 'currency',
      type: 'select',
      required: true,
      defaultValue: currency,
      options: currencyOptions(),
    },
    {
      name: 'interval',
      type: 'select',
      required: true,
      defaultValue: 'month',
      options: [
        {
          label: tr('donation:recurringDonations.intervalMonthly'),
          value: 'month',
        },
        {
          label: tr('donation:recurringDonations.intervalYearly'),
          value: 'year',
        },
      ],
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'active',
      // The processor's own status strings, never a reinterpretation.
      options: [
        {
          label: tr('donation:recurringDonations.statusActive'),
          value: 'active',
        },
        {
          label: tr('donation:recurringDonations.statusTrialing'),
          value: 'trialing',
        },
        {
          label: tr('donation:recurringDonations.statusPastDue'),
          value: 'past_due',
        },
        {
          label: tr('donation:recurringDonations.statusUnpaid'),
          value: 'unpaid',
        },
        {
          label: tr('donation:recurringDonations.statusCanceled'),
          value: 'canceled',
        },
        {
          label: tr('donation:recurringDonations.statusIncomplete'),
          value: 'incomplete',
        },
        {
          label: tr('donation:recurringDonations.statusIncompleteExpired'),
          value: 'incomplete_expired',
        },
        {
          label: tr('donation:recurringDonations.statusPaused'),
          value: 'paused',
        },
      ],
      admin: {
        description: tr('donation:recurringDonations.statusDescription'),
      },
    },
    {
      name: 'startedAt',
      type: 'date',
      required: true,
      admin: { date: { pickerAppearance: 'dayOnly' } },
    },
    {
      name: 'timeZone',
      type: 'text',
      admin: {
        description: tr('donation:recurringDonations.timeZoneDescription'),
      },
    },
    {
      name: 'canceledAt',
      type: 'date',
      admin: { date: { pickerAppearance: 'dayOnly' } },
    },
  ],
  timestamps: true,
  versions: false,
})

/**
 * Refuses, in the closing page's words, while `donor` has a recurring
 * donation still running.
 */
const refuseWhileRecurringDonationRuns = async (
  req: PayloadRequest,
  donor: number | string,
): Promise<void> => {
  const running = await req.payload.count({
    collection: 'recurring-donations',
    overrideAccess: true,
    req,
    where: {
      and: [
        { donor: { equals: donor } },
        { status: { not_in: [...ENDED_RECURRING_DONATION_STATUSES] } },
        // One the donor has cancelled keeps its status to the period's end.
        { canceledAt: { exists: false } },
      ],
    },
  })
  if (running.totalDocs > 0) {
    throw refuse(
      409,
      'donation.refusals.closeWithRecurring',
      'This account has a recurring donation that is still running. Cancel the recurring donation first, then close the account.',
    )
  }
}

/**
 * An account is not closed from under a recurring donation still running:
 * the processor would go on charging a person who can no longer reach the
 * page that cancels it. Closing is Payload's own trash, so `deletedAt` going
 * from empty to set is all this reads; a restore and every other save pass.
 * Put on the users collection by this module's plugin, since only this
 * module knows recurring donations exist.
 */
export const refuseClosingWithRecurringDonation: CollectionBeforeChangeHook<
  TypeWithID & { deletedAt?: null | string }
> = async ({ data, originalDoc, req }) => {
  if (!data.deletedAt || !originalDoc || originalDoc.deletedAt) return
  await refuseWhileRecurringDonationRuns(req, originalDoc.id)
}

/** The same refusal for a delete outright, which skips the trash. */
export const refuseDeletingWithRecurringDonation: CollectionBeforeDeleteHook =
  async ({ id, req }) => refuseWhileRecurringDonationRuns(req, id)
