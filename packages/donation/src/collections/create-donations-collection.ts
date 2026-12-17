import {
  APIError,
  createCreatedByField,
  type CollectionBeforeDeleteHook,
  type CollectionConfig,
  type FieldAccess,
  type NumberFieldSingleValidation,
} from 'payload'

import {
  getCurrencyOptions,
  validateWholeAmount,
} from '@pravahaone/payload-payment'
import { PAYMENT_METHOD_OPTIONS } from '@pravahaone/payload-payment/lib'
import {
  createSetPublicIdHook,
  assertNoStaleSave,
} from '@pravahaone/shared/payload'

import {
  createDonationsAccess,
  canReadDonationsField,
} from '../access/predicates'
import { createCheckoutEndpoint } from '../endpoints/create-checkout'
import { sendReceiptEndpoint } from '../endpoints/send-receipt'
import type { ResolvedDonationOptions } from '../options'
import { waysToDonateEndpoint } from '../server/ways-to-donate'
import { groupLabel, tr } from '../translations/labels'
import type { Donation } from '../types'
import {
  normalizeDonationDate,
  setDefaultLocation,
  donationLocationField,
  getTimezoneWhereDonated,
  setDonationTimezone,
} from './donation-location'
import { donationPartyFields, setDonorFromAccount } from './donation-party'
import {
  donationReceiptFields,
  clearUnusedReceiptFields,
  setReceiptingEntity,
} from './donation-receipt'

/**
 * Validates the fee a donor added to cover the processor's: a whole amount,
 * less than the amount it is part of.
 */
export const validateCoveredFee: NumberFieldSingleValidation = (
  value,
  args,
) => {
  const whole = validateWholeAmount(value, args)
  if (whole !== true) return whole
  const amount = (args.siblingData as { amount?: unknown }).amount
  return value == null || typeof amount !== 'number' || value < amount
    ? true
    : args.req.t('donation:donations.coveredFeeNotBelowAmount' as never)
}

const stampDonationPublicId = createSetPublicIdHook<Donation>({
  collection: 'donations',
})

/**
 * Refuses a signed-in person's delete of a donation unless it failed, sent no
 * receipt and has no processor reference: a paid or receipted donation is
 * corrected or refunded instead. Neither of those fields can be changed
 * through the API. A delete with no user, such as a seed's, is allowed.
 */
const assertCanDeleteDonation: CollectionBeforeDeleteHook = async ({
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
 * Field access for what the processor reported of a charge: its amount,
 * fee, currency, method, outcome and time. A donation the processor's
 * webhook recorded keeps them as the processor gave them, and a refund or a
 * dispute there changes them; staff change them on a donation they entered.
 */
const unlessFromProcessor: FieldAccess<Donation> = ({ doc }) =>
  !doc?.processorReference

/**
 * The `donations` collection: one document per donation, whatever the
 * payment method, never a total. The Stripe webhook records a card donation;
 * staff enter every other one (a check, cash, Zelle, PayPal). The annual
 * letter and reports add these documents up.
 *
 * The donor is an email and a name, with an account only where they have one,
 * so a guest donates and is receipted. `amount` is in the smallest unit of
 * `currency`, as Stripe gives it, so no total is summed in floating point.
 * Access is {@link createDonationsAccess}'s.
 */
export const createDonationsCollection = ({
  currency,
  places,
  slugMap: slugs,
}: ResolvedDonationOptions): CollectionConfig => ({
  slug: 'donations',
  access: createDonationsAccess('donor'),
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
      assertNoStaleSave((req) =>
        req.t('donation:donations.changedSinceOpened' as never),
      ),
    ],
    beforeValidate: [
      setDonorFromAccount,
      ...(places ? [setDefaultLocation] : []),
      setDonationTimezone,
      normalizeDonationDate,
      clearUnusedReceiptFields,
      ...(places ? [setReceiptingEntity] : []),
    ],
    afterChange: [stampDonationPublicId],
    beforeDelete: [assertCanDeleteDonation],
  },
  fields: [
    {
      // Not unique: a collision is rare but possible, and every lookup by
      // `publicId` also checks the verification code's tag.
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
      access: { update: unlessFromProcessor },
      type: 'number',
      validate: validateWholeAmount,
      required: true,
      min: 1,
      admin: {
        description: tr('donation:donations.amountDescription'),
        step: 1,
      },
    },
    {
      name: 'coveredFee',
      access: { update: unlessFromProcessor },
      type: 'number',
      validate: validateCoveredFee,
      min: 0,
      admin: {
        description: tr('donation:donations.coveredFeeDescription'),
        step: 1,
      },
    },
    {
      name: 'currency',
      access: { update: unlessFromProcessor },
      type: 'select',
      required: true,
      defaultValue: currency,
      options: getCurrencyOptions(),
      admin: {
        description: tr('donation:donations.currencyDescription'),
      },
    },
    {
      name: 'method',
      access: { update: unlessFromProcessor },
      type: 'select',
      required: true,
      options: PAYMENT_METHOD_OPTIONS,
      admin: {
        description: tr('donation:donations.methodDescription'),
      },
    },
    {
      name: 'status',
      access: { update: unlessFromProcessor },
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
      // Kept beside `amount`, never subtracted from it; `getNetAmount` gives
      // the difference.
      name: 'refundedAmount',
      access: { update: unlessFromProcessor },
      type: 'number',
      validate: validateWholeAmount,
      min: 0,
      admin: {
        description: tr('donation:donations.refundedAmountDescription'),
        step: 1,
      },
    },
    {
      name: 'donatedAt',
      access: { update: unlessFromProcessor },
      type: 'date',
      required: true,
      admin: {
        date: { pickerAppearance: 'dayOnly' },
        description: tr('donation:donations.donatedAtDescription'),
      },
    },
    {
      name: 'timezone',
      access: { update: unlessFromProcessor },
      type: 'text',
      hooks: { afterRead: [getTimezoneWhereDonated] },
      admin: {
        description: tr('donation:donations.timezoneDescription'),
      },
    },
    {
      name: 'externalReference',
      type: 'text',
      // Not unique: a check number or one inbox payment split across donations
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
        read: canReadDonationsField,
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
        access: { read: canReadDonationsField },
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
