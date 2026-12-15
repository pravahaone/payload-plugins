import type { CollectionSlug, Field } from 'payload'

import {
  paymentEntriesField,
  PAYMENT_REPORTS_SLUG,
  validateWholeAmount,
} from '@pravahaone/payload-payment'

import { canManageOrdersField } from '../access/predicates'
import { tr } from '../translations/labels'
import { getPaymentStatusOptions } from './options'

/**
 * Field access that lets only the plugin's own code, which skips field
 * access, write the value; a save from the admin panel or REST leaves it.
 */
const serverOnly = { update: () => false }

/**
 * How an order is paid, as the customer may see it: the hold placed at
 * checkout and where it stands, when it was charged, by which method,
 * and for a card its brand and last four digits: what a statement shows,
 * and nothing a statement does not. The transaction behind the order holds
 * the Stripe ids and is staff's alone. An order paid when it is collected
 * has no hold: it is `due` until the payments staff record on it cover its
 * total, and shows a payment its customer reports sending ahead until the
 * bank has it.
 */
export const paymentFields = (users: CollectionSlug): Field[] => [
  {
    name: 'payment',
    type: 'group',
    admin: {
      description: tr('store:payment.description'),
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'status',
            access: serverOnly,
            type: 'select',
            defaultValue: 'authorized',
            options: getPaymentStatusOptions(),
            admin: { width: '40%', readOnly: true },
          },
          {
            name: 'method',
            access: serverOnly,
            type: 'text',
            admin: {
              width: '20%',
              description: tr('store:payment.methodDescription'),
              readOnly: true,
            },
          },
          {
            name: 'cardBrand',
            access: serverOnly,
            type: 'text',
            admin: { width: '20%', readOnly: true },
          },
          {
            name: 'cardLast4',
            access: serverOnly,
            type: 'text',
            admin: { width: '20%', readOnly: true },
          },
        ],
      },
      {
        name: 'refundedAmount',
        access: serverOnly,
        type: 'number',
        validate: validateWholeAmount,
        admin: {
          description: tr('store:payment.refundedAmountDescription'),
          readOnly: true,
        },
      },
      // Staff refund a card payment here, in whole or in part.
      {
        name: 'refund',
        type: 'ui',
        admin: {
          components: {
            Field: '@pravahaone/payload-store/client#OrderRefund',
          },
        },
      },
      {
        name: 'processorMethod',
        access: serverOnly,
        type: 'text',
        maxLength: 40,
        admin: {
          description: tr('store:payment.processorMethodDescription'),
          readOnly: true,
        },
      },
      {
        type: 'row',
        fields: [
          {
            name: 'authorizedAt',
            access: serverOnly,
            type: 'date',
            admin: { width: '25%', readOnly: true },
          },
          {
            name: 'captureBy',
            access: serverOnly,
            type: 'date',
            admin: {
              width: '25%',
              description: tr('store:payment.captureByDescription'),
              readOnly: true,
            },
          },
          {
            name: 'paidAt',
            access: serverOnly,
            type: 'date',
            admin: { width: '25%', readOnly: true },
          },
          {
            name: 'payAgainBy',
            access: serverOnly,
            type: 'date',
            admin: {
              width: '25%',
              description: tr('store:payment.payAgainByDescription'),
              readOnly: true,
            },
          },
        ],
      },
      paymentEntriesField({
        description: tr('store:payment.entriesDescription'),
        internalRead: canManageOrdersField,
        update: canManageOrdersField,
        users,
      }),
      // The payment the customer says they sent ahead, while it waits for
      // the bank. Set and cleared by the payment plugin.
      {
        name: 'report',
        type: 'relationship',
        relationTo: PAYMENT_REPORTS_SLUG,
        access: { update: canManageOrdersField },
        admin: {
          description: tr('store:payment.reportDescription'),
          readOnly: true,
        },
      },
    ],
  },
]
