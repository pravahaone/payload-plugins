import type { CollectionSlug, Field } from 'payload'

import {
  currencyOptions,
  wholeAmount,
  paymentEntriesField,
  PAYMENT_REPORTS_SLUG,
} from '@pravahaone/payload-payment'
import { PAYMENT_METHOD_OPTIONS } from '@pravahaone/payload-payment/lib'

import {
  manageBookingsFieldLevel,
  readsBookingInternals,
} from '../access/predicates'
import { tr } from '../translations/labels'
import { settlementOptions } from './options'

/** Where a booking's money stands. */
const PAYMENT_STATUSES = [
  { label: tr('reservation:payment.statuses.none'), value: 'none' },
  { label: tr('reservation:payment.statuses.due'), value: 'due' },
  {
    label: tr('reservation:payment.statuses.processing'),
    value: 'processing',
  },
  { label: tr('reservation:payment.statuses.reported'), value: 'reported' },
  { label: tr('reservation:payment.statuses.paid'), value: 'paid' },
] as const

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number]['value']

/**
 * The `payment` group: what a booking records of its money. It holds the amount
 * agreed when it was made, the payment entries with the amount paid as their
 * sum, the settlement copied from the price (so a later price change leaves the
 * booking as agreed), a staff discount with its reason, and Stripe's
 * identifiers, never card data. `status` and the amount paid are set on every
 * save. A member reads their own; only staff change the amounts. A booking with
 * no price (one staff make in the admin panel) still names the currency.
 */
export const paymentField = ({
  currency,
  users,
}: {
  currency: string
  /** The app's users collection, which records who entered a payment entry. */
  users: CollectionSlug
}): Field => ({
  name: 'payment',
  type: 'group',
  admin: {
    description: tr('reservation:payment.groupDescription'),
  },
  fields: [
    {
      type: 'row',
      fields: [
        {
          name: 'status',
          type: 'select',
          defaultValue: 'none',
          options: [...PAYMENT_STATUSES],
          admin: {
            description: tr('reservation:payment.statusDescription'),
            readOnly: true,
          },
        },
        {
          name: 'settlement',
          type: 'select',
          options: settlementOptions(),
          access: { update: manageBookingsFieldLevel },
          admin: {
            description: tr('reservation:payment.settlementDescription'),
            readOnly: true,
          },
        },
        {
          name: 'currency',
          type: 'select',
          defaultValue: currency,
          options: currencyOptions(),
          access: { update: manageBookingsFieldLevel },
          admin: { readOnly: true },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'amountAgreed',
          type: 'number',
          validate: wholeAmount,
          min: 0,
          defaultValue: 0,
          access: { update: manageBookingsFieldLevel },
          admin: {
            description: tr('reservation:payment.amountAgreedDescription'),
          },
        },
        {
          name: 'amountPaid',
          type: 'number',
          validate: wholeAmount,
          min: 0,
          defaultValue: 0,
          access: { update: manageBookingsFieldLevel },
          admin: {
            description: tr('reservation:payment.amountPaidDescription'),
            readOnly: true,
          },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'declaredMethod',
          type: 'select',
          access: { update: manageBookingsFieldLevel },
          options: PAYMENT_METHOD_OPTIONS.filter(
            (option) => option.value !== 'card',
          ),
          admin: {
            description: tr('reservation:payment.declaredMethodDescription'),
          },
        },
        {
          name: 'reminderSentAt',
          type: 'date',
          access: { update: manageBookingsFieldLevel },
          admin: {
            description: tr('reservation:payment.reminderSentAtDescription'),
            readOnly: true,
          },
        },
      ],
    },
    // While the member's reported payment waits for the bank, the status is
    // `reported`; the payment plugin sets and clears it.
    {
      name: 'report',
      type: 'relationship',
      relationTo: PAYMENT_REPORTS_SLUG,
      access: { update: manageBookingsFieldLevel },
      admin: {
        description: tr('reservation:payment.reportDescription'),
        readOnly: true,
      },
    },
    // A gift beside the price (the price's `invitesGift`): never part of
    // what was agreed, so the owing, the desk and the status leave it out.
    // It is charged with the booking's first online payment and recorded
    // as a donation by the module that records gifts.
    {
      type: 'row',
      fields: [
        {
          name: 'gift',
          type: 'number',
          validate: wholeAmount,
          min: 0,
          defaultValue: 0,
          access: { update: manageBookingsFieldLevel },
          admin: {
            description: tr('reservation:payment.giftDescription'),
          },
        },
        {
          name: 'giftGiven',
          type: 'checkbox',
          defaultValue: false,
          access: { update: manageBookingsFieldLevel },
          admin: {
            description: tr('reservation:payment.giftGivenDescription'),
            readOnly: true,
          },
        },
      ],
    },
    {
      name: 'discountReason',
      type: 'textarea',
      // Staff's own words, never shown to the guest.
      access: { read: readsBookingInternals, update: manageBookingsFieldLevel },
      admin: {
        description: tr('reservation:payment.discountReasonDescription'),
      },
    },
    paymentEntriesField({
      description: tr('reservation:payment.entriesDescription'),
      internalRead: readsBookingInternals,
      update: manageBookingsFieldLevel,
      users,
    }),
    {
      type: 'collapsible',
      label: tr('reservation:payment.processorLabel'),
      admin: { initCollapsed: true },
      fields: [
        {
          name: 'processor',
          access: { update: manageBookingsFieldLevel },
          type: 'select',
          options: [
            {
              label: tr('reservation:payment.processorStripe'),
              value: 'stripe',
            },
          ],
          admin: { readOnly: true },
        },
        {
          name: 'checkoutId',
          access: { update: manageBookingsFieldLevel },
          type: 'text',
          index: true,
          admin: { readOnly: true },
        },
        {
          name: 'paymentId',
          access: { update: manageBookingsFieldLevel },
          type: 'text',
          index: true,
          admin: { readOnly: true },
        },
        {
          name: 'processingPaymentId',
          access: { update: manageBookingsFieldLevel },
          type: 'text',
          admin: {
            description: tr(
              'reservation:payment.processingPaymentIdDescription',
            ),
            readOnly: true,
          },
        },
      ],
    },
  ],
})
