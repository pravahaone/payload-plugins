import type {
  CollectionBeforeChangeHook,
  CollectionBeforeDeleteHook,
  CollectionConfig,
  FieldAccess,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import {
  getCurrencyOptions,
  validateWholeAmount,
} from '@pravahaone/payload-payment'
import {
  createRefusalError,
  assertNoStaleSave,
} from '@pravahaone/shared/payload'

import { createDonationsAccess } from '../access/predicates'
import { createPortalEndpoint } from '../endpoints/create-portal'
import { ENDED_RECURRING_DONATION_STATUSES } from '../lib/recurring-status'
import type { ResolvedDonationOptions } from '../options'
import { groupLabel, tr } from '../translations/labels'
import type { RecurringDonation } from '../types'
import { validateCoveredFee } from './create-donations-collection'
import { setDefaultLocation, donationLocationField } from './donation-location'
import { donationPartyFields, setDonorFromAccount } from './donation-party'

/**
 * Field access for the processor's id of a recurring donation: once set, it
 * names the subscription the donor's billing portal opens, and only the
 * processor's webhook changes it. Staff set it on a row that has none.
 */
const unlessFromProcessor: FieldAccess<RecurringDonation> = ({ doc }) =>
  !doc?.processorReference

/**
 * The `recurring-donations` collection: a recurring donation's state
 * at the processor (its status and the processor's ids), written by the
 * Stripe webhook and corrected by staff. Each charge is a document of
 * `donations`, as a one-time donation is. `processor` is a select so that a
 * second processor is an added option, not a schema change. Access is
 * {@link createDonationsAccess}'s, as for `donations`.
 */
export const createRecurringDonationsCollection = ({
  currency,
  places,
  slugMap: slugs,
}: ResolvedDonationOptions): CollectionConfig => ({
  slug: 'recurring-donations',
  access: createDonationsAccess('donor'),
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
      assertNoStaleSave((req) =>
        req.t('donation:recurringDonations.changedSinceOpened' as never),
      ),
    ],
    beforeValidate: [
      setDonorFromAccount,
      ...(places ? [setDefaultLocation] : []),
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
      access: { update: unlessFromProcessor },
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
      validate: validateWholeAmount,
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
      validate: validateCoveredFee,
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
      options: getCurrencyOptions(),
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
      name: 'timezone',
      type: 'text',
      admin: {
        description: tr('donation:recurringDonations.timezoneDescription'),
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
 * Throws, with the close-account page's message, while `donor` has a
 * recurring donation still running.
 */
const assertNoRunningRecurringDonation = async (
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
    throw createRefusalError(
      409,
      'donation.refusals.closeWithRecurring',
      'This account has a recurring donation that is still running. Cancel the recurring donation first, then close the account.',
    )
  }
}

/**
 * Refuses to close an account while its recurring donation runs: Stripe would
 * go on charging a person who can no longer reach the page that cancels it.
 * Closing moves the account to Payload's trash, so only `deletedAt` changing
 * from empty to set is checked; a restore and every other save pass.
 */
export const assertNoRecurringDonationOnClose: CollectionBeforeChangeHook<
  TypeWithID & { deletedAt?: null | string }
> = async ({ data, originalDoc, req }) => {
  if (!data.deletedAt || !originalDoc || originalDoc.deletedAt) return
  await assertNoRunningRecurringDonation(req, originalDoc.id)
}

/** Refuses to delete an account outright while its recurring donation runs. */
export const assertNoRecurringDonationOnDelete: CollectionBeforeDeleteHook =
  async ({ id, req }) => assertNoRunningRecurringDonation(req, id)
