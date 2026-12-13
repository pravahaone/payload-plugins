import {
  APIError,
  createCreatedByField,
  type CollectionBeforeDeleteHook,
  type CollectionConfig,
  type NumberFieldSingleValidation,
} from 'payload'

import { wholeAmount } from '@pravahaone/payload-payment'
import { PAYMENT_METHOD_OPTIONS } from '@pravahaone/payload-payment/lib'
import {
  createStampPublicIdHook,
  refuseStaleSaves,
} from '@pravahaone/shared/payload'

import { donationsAccess, readDonationsFieldLevel } from '../access/predicates'
import { createCheckoutEndpoint } from '../endpoints/create-checkout'
import { sendReceiptEndpoint } from '../endpoints/send-receipt'
import type { ResolvedDonationOptions } from '../options'
import { waysToDonateEndpoint } from '../server/ways-to-donate'
import { groupLabel, tr } from '../translations/labels'
import type { Donation } from '../types'
import { currencyOptions } from './currency'
import {
  dayWhereGiven,
  defaultToMainLocation,
  donationLocationField,
  readZoneWhereGiven,
  zoneWhereGiven,
} from './donation-location'
import { donationPartyFields, partyFromDonor } from './donation-party'
import {
  donationReceiptFields,
  keepReceiptCoherent,
  stampReceiptingEntity,
} from './donation-receipt'

/**
 * Validates the fee a donor added to cover the processor's: a whole amount,
 * less than the amount it is part of.
 */
export const coveredFeeWithinAmount: NumberFieldSingleValidation = (
  value,
  args,
) => {
  const whole = wholeAmount(value, args)
  if (whole !== true) return whole
  const amount = (args.siblingData as { amount?: unknown }).amount
  return value == null || typeof amount !== 'number' || value < amount
    ? true
    : args.req.t('donation:donations.coveredFeeNotBelowAmount' as never)
}

const stampDonationPublicId = createStampPublicIdHook<Donation>({
  collection: 'donations',
})

/**
 * A donation that was paid or receipted is not deleted by a person: it is
 * corrected, or refunded. Only a row that failed, sent no receipt and was
 * not taken by the processor goes; neither the receipt's mark nor the
 * processor's reference can be changed through the API. Code a site runs
 * without a signed-in person (a seed) may still clear one.
 */
const refuseDeletingPaidDonation: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  if (!req.user) return
  const donation = (await req.payload.findByID({
    collection: 'donations',
    depth: 0,
    id,
    overrideAccess: true,
    req,
    select: { processorReference: true, receiptSent: true, status: true },
  })) as Pick<Donation, 'processorReference' | 'receiptSent' | 'status'>
  if (
    donation.processorReference ||
    donation.receiptSent ||
    donation.status !== 'failed'
  ) {
    // server-string: staff — donations are deleted from the admin panel
    throw new APIError(req.t('donation:donations.deleteRefused' as never), 409)
  }
}

/**
 * The ledger: one row per donation, whatever the rail, never a rolled-up
 * total. A card donation arrives by the processor's webhook;
 * every other rail (a check, cash, Zelle, PayPal) is a row a staff
 * member enters, one at a time. The annual letter and every report derive
 * their totals from the rows, never the reverse.
 *
 * Not ecommerce, and never becomes it: the
 * collection has no dependency on an orders model and a site with
 * no store still accepts donations. The donor is the row's email and name,
 * an account only where they have one, so a guest
 * donates and is receipted. `amount` is in the smallest unit of `currency`, the
 * processor's own convention, so a webhook row copies the processor's
 * amount and no total is ever summed in floating point.
 *
 * Access is the ledger's rule (`access/predicates.ts`): an account reads its
 * own rows, `donation.readDonations` and `donation.manageDonations` read every row, and
 * `donation.manageDonations` alone writes; the processor's webhook writes through
 * the Local API with access overridden, as every system write does.
 */
export const donations = ({
  currency,
  places,
  slugs,
}: ResolvedDonationOptions): CollectionConfig => ({
  slug: 'donations',
  access: donationsAccess('donor'),
  admin: {
    defaultColumns: [
      'name',
      'email',
      'amount',
      'method',
      'status',
      'donatedAt',
    ],
    description: tr('donation:donations.collectionDescription'),
    group: groupLabel,
    useAsTitle: 'email',
  },
  endpoints: [
    createCheckoutEndpoint,
    sendReceiptEndpoint,
    waysToDonateEndpoint,
  ],
  hooks: {
    // A save from a form opened before a refund or a dispute was recorded
    // would write the old status and amount back.
    beforeOperation: [
      refuseStaleSaves((req) =>
        req.t('donation:donations.changedSinceOpened' as never),
      ),
    ],
    beforeValidate: [
      partyFromDonor,
      ...(places ? [defaultToMainLocation] : []),
      zoneWhereGiven,
      dayWhereGiven,
      keepReceiptCoherent,
      ...(places ? [stampReceiptingEntity] : []),
    ],
    afterChange: [stampDonationPublicId],
    beforeDelete: [refuseDeletingPaidDonation],
  },
  fields: [
    {
      // Derived from the real id once it exists (`derivePublicId`): the
      // reference a donation's identity leaves the system under: the
      // verification code on a receipt, the processor's metadata. Never
      // edited, never proof of identity alone (the HMAC tag is), and not
      // unique: a collision is rare but real, and every lookup by
      // `publicId` disambiguates by the tag, so a unique constraint would
      // add a failure mode and remove no check.
      name: 'publicId',
      type: 'text',
      index: true,
      access: {
        update: () => false,
      },
      admin: {
        description: tr('donation:donations.publicIdDescription'),
        readOnly: true,
      },
    },
    ...donationPartyFields(slugs.users, 'donation:donations.donorDescription'),
    ...(places ? [donationLocationField()] : []),
    ...donationReceiptFields(places),
    {
      name: 'amount',
      type: 'number',
      validate: wholeAmount,
      required: true,
      min: 1,
      admin: {
        description: tr('donation:donations.amountDescription'),
        step: 1,
      },
    },
    {
      name: 'coveredFee',
      type: 'number',
      validate: coveredFeeWithinAmount,
      min: 0,
      admin: {
        description: tr('donation:donations.coveredFeeDescription'),
        step: 1,
      },
    },
    {
      name: 'currency',
      type: 'select',
      required: true,
      defaultValue: currency,
      options: currencyOptions(),
      admin: {
        description: tr('donation:donations.currencyDescription'),
      },
    },
    {
      name: 'method',
      type: 'select',
      required: true,
      options: PAYMENT_METHOD_OPTIONS,
      admin: {
        description: tr('donation:donations.methodDescription'),
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'completed',
      options: [
        { label: tr('donation:donations.statusCompleted'), value: 'completed' },
        { label: tr('donation:donations.statusRefunded'), value: 'refunded' },
        { label: tr('donation:donations.statusDisputed'), value: 'disputed' },
        { label: tr('donation:donations.statusFailed'), value: 'failed' },
      ],
      admin: {
        description: tr('donation:donations.statusDescription'),
      },
    },
    {
      // Beside `amount`, never taken from it: the row keeps what was charged,
      // and what stands is the difference (`standingAmountOf`).
      name: 'refundedAmount',
      type: 'number',
      validate: wholeAmount,
      min: 0,
      admin: {
        description: tr('donation:donations.refundedAmountDescription'),
        step: 1,
      },
    },
    {
      name: 'donatedAt',
      type: 'date',
      required: true,
      admin: {
        date: { pickerAppearance: 'dayOnly' },
        description: tr('donation:donations.donatedAtDescription'),
      },
    },
    {
      name: 'timeZone',
      type: 'text',
      hooks: { afterRead: [readZoneWhereGiven] },
      admin: {
        description: tr('donation:donations.timeZoneDescription'),
      },
    },
    {
      name: 'externalReference',
      type: 'text',
      // Not unique: a check number or one inbox payment split across gifts
      // repeats it; `processorReference` keeps the processor's ids single.
      index: true,
      admin: {
        description: tr('donation:donations.externalReferenceDescription'),
      },
    },
    {
      name: 'processorReference',
      type: 'text',
      unique: true,
      // Written by the processor's webhook alone.
      access: { update: () => false },
      // A copy is not the processor's charge.
      hooks: { beforeDuplicate: [() => undefined] },
      admin: {
        description: tr('donation:donations.processorReferenceDescription'),
        readOnly: true,
      },
    },
    {
      name: 'processorMethod',
      type: 'text',
      maxLength: 40,
      admin: {
        description: tr('donation:donations.processorMethodDescription'),
        readOnly: true,
      },
    },
    {
      name: 'givenWith',
      type: 'text',
      admin: {
        description: tr('donation:donations.givenWithDescription'),
        readOnly: true,
      },
    },
    {
      name: 'givenWithValue',
      type: 'number',
      admin: {
        condition: (data) => Boolean(data?.givenWith),
        description: tr('donation:donations.givenWithValueDescription'),
        readOnly: true,
      },
    },
    {
      name: 'note',
      type: 'textarea',
      access: {
        // Staff only: a donor reading their own donation never sees it.
        read: readDonationsFieldLevel,
      },
      admin: {
        description: tr('donation:donations.noteDescription'),
      },
    },
    // Who entered the donation, not who donated: set from the signed-in staff
    // member and refused from a client. Empty where the webhook recorded it.
    createCreatedByField({
      overrides: {
        // Staff only, as every authorship field: a donor never reads it.
        access: { read: readDonationsFieldLevel },
        admin: {
          description: tr('donation:donations.enteredByDescription'),
          hidden: false,
          readOnly: true,
        },
      },
    }),
    {
      name: 'receiptSent',
      type: 'checkbox',
      defaultValue: false,
      // Set by the code that sends the receipt, never cleared by a person.
      access: { update: () => false },
      admin: {
        description: tr('donation:donations.receiptSentDescription'),
      },
    },
  ],
  timestamps: true,
  // Every change leaves a version, with who made it.
  versions: true,
})
