import type { CollectionConfig } from 'payload'

import { bankFeedEndpoints } from '../feed/endpoints'
import { getCurrencyOptions, validateWholeAmount } from '../fields/money'
import { PAYMENT_METHOD_OPTIONS } from '../lib/payment-methods'
import type { ResolvedPaymentOptions } from '../options'
import { INCOMING_PAYMENTS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'
import { canReconcilePayments } from './access'
import { inboxEndpoints } from './endpoints'

/** Where an incoming payment stands with the people who allocate it. */
const INCOMING_PAYMENT_STATUSES = [
  { label: tr('payment:incomingPayments.statusUnmatched'), value: 'unmatched' },
  { label: tr('payment:incomingPayments.statusSuggested'), value: 'suggested' },
  { label: tr('payment:incomingPayments.statusAllocated'), value: 'allocated' },
  { label: tr('payment:incomingPayments.statusIgnored'), value: 'ignored' },
] as const

/** Money in, or a refund the processor sent back out. */
const INCOMING_PAYMENT_KINDS = [
  { label: tr('payment:incomingPayments.kindPayment'), value: 'payment' },
  { label: tr('payment:incomingPayments.kindRefund'), value: 'refund' },
] as const

/**
 * The `incoming-payments` collection, the payments inbox: money that reached
 * the organization outside the processor, one document per payment, written
 * by a source (a bank's export, a processor's report) and allocated by a
 * person to what it was for. A source's key is unique within the source, so
 * reading the same export twice records nothing twice. A payment is never
 * typed in here: one a person types goes straight onto the donation or the
 * booking, and the payment that later arrives for it is attached to that
 * entry.
 *
 * A refund the processor made is a document too, where no plugin could
 * settle it alone: part of a payment, a booking's, a payment two records
 * shared, or a refund that failed. It names what it reverses, is never
 * allocated, and is set aside, with what was done, once a person has dealt
 * with it.
 */
export const createIncomingPaymentsCollection = ({
  bank,
  currency,
  slugMap: slugs,
}: ResolvedPaymentOptions): CollectionConfig => ({
  slug: INCOMING_PAYMENTS_SLUG,
  // A payment changes only through its endpoints, which check and lock it.
  access: {
    create: () => false,
    delete: () => false,
    read: canReconcilePayments,
    update: () => false,
  },
  admin: {
    // The list is the inbox: Payload's own search, filters, columns and
    // paging, newest first, and a bank's export read from its menu, where
    // the import-export plugin adds its own. With a bank feed, its accounts
    // and their link are in the same menu, and a notice above the list says
    // when no account is being read.
    components:
      bank.profiles.size > 0 || bank.feed
        ? {
            ...(bank.feed
              ? {
                  beforeListTable: [
                    '@pravahaone/payload-payment/client#BankFeedNotice',
                  ],
                }
              : {}),
            listMenuItems: [
              ...(bank.profiles.size > 0
                ? [
                    {
                      clientProps: {
                        profiles: [...bank.profiles.values()].map(
                          ({ key, label }) => ({ key, label }),
                        ),
                      },
                      path: '@pravahaone/payload-payment/client#BankExportMenu',
                    },
                  ]
                : []),
              ...(bank.feed
                ? ['@pravahaone/payload-payment/client#BankFeedMenu']
                : []),
            ],
          }
        : undefined,
    defaultColumns: [
      'receivedAt',
      'kind',
      'payerLabel',
      'amount',
      'method',
      'status',
    ],
    description: tr('payment:incomingPayments.collectionDescription'),
    group: groupLabel,
    listSearchableFields: ['payerLabel', 'reference', 'memo'],
    useAsTitle: 'payerLabel',
  },
  defaultSort: '-receivedAt',
  endpoints: [...inboxEndpoints, ...bankFeedEndpoints],
  indexes: [{ fields: ['source', 'sourceKey'], unique: true }],
  labels: {
    plural: tr('payment:incomingPayments.plural'),
    singular: tr('payment:incomingPayments.singular'),
  },
  fields: [
    // The panel that records what the payment was for, or why it is set
    // aside, through the inbox's endpoints. Holds no data of its own.
    {
      name: 'allocate',
      type: 'ui',
      admin: {
        components: {
          Field: {
            clientProps: { usersSlug: slugs.users },
            path: '@pravahaone/payload-payment/client#AllocatePanel',
          },
        },
      },
    },
    {
      name: 'kind',
      type: 'select',
      required: true,
      defaultValue: 'payment',
      index: true,
      options: [...INCOMING_PAYMENT_KINDS],
      admin: {
        description: tr('payment:incomingPayments.kindDescription'),
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'unmatched',
      index: true,
      options: [...INCOMING_PAYMENT_STATUSES],
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'amount',
          type: 'number',
          validate: validateWholeAmount,
          required: true,
          min: 1,
          admin: {
            components: {
              Cell: '@pravahaone/payload-payment/client#AmountCell',
            },
            description: tr('payment:incomingPayments.amountDescription'),
            readOnly: true,
          },
        },
        {
          name: 'fee',
          type: 'number',
          validate: validateWholeAmount,
          min: 0,
          admin: {
            components: {
              Cell: '@pravahaone/payload-payment/client#AmountCell',
            },
            description: tr('payment:incomingPayments.feeDescription'),
            readOnly: true,
          },
        },
        {
          name: 'currency',
          type: 'select',
          required: true,
          defaultValue: currency,
          options: getCurrencyOptions(),
          admin: { readOnly: true },
        },
      ],
    },
    {
      type: 'row',
      fields: [
        {
          name: 'method',
          type: 'select',
          required: true,
          options: PAYMENT_METHOD_OPTIONS,
          admin: { readOnly: true },
        },
        {
          name: 'receivedAt',
          type: 'date',
          required: true,
          index: true,
          admin: {
            date: { pickerAppearance: 'dayOnly' },
            readOnly: true,
          },
        },
      ],
    },
    {
      // The list's title: a group's subfield cannot be one.
      name: 'payerLabel',
      type: 'text',
      admin: { hidden: true },
    },
    {
      name: 'payer',
      type: 'group',
      admin: { readOnly: true },
      fields: [
        { name: 'name', type: 'text' },
        { name: 'email', type: 'email' },
        {
          name: 'identity',
          type: 'text',
          index: true,
          admin: {
            description: tr('payment:incomingPayments.identityDescription'),
          },
        },
      ],
    },
    {
      name: 'reference',
      type: 'text',
      admin: {
        description: tr('payment:incomingPayments.referenceDescription'),
        readOnly: true,
      },
    },
    {
      // What the reference is matched by: lower-cased, as a member's
      // reported number is.
      name: 'referenceKey',
      type: 'text',
      index: true,
      admin: { hidden: true },
    },
    {
      name: 'memo',
      type: 'textarea',
      admin: {
        description: tr('payment:incomingPayments.memoDescription'),
        readOnly: true,
      },
    },
    {
      name: 'reverses',
      type: 'array',
      admin: {
        condition: (data) => data?.kind === 'refund',
        description: tr('payment:incomingPayments.reversesDescription'),
        readOnly: true,
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'label', type: 'text', required: true },
            {
              name: 'amount',
              type: 'number',
              validate: validateWholeAmount,
              required: true,
              min: 0,
            },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'collection', type: 'text', required: true, index: true },
            { name: 'doc', type: 'text', required: true, index: true },
          ],
        },
      ],
    },
    {
      name: 'allocations',
      type: 'array',
      admin: {
        description: tr('payment:incomingPayments.allocationsDescription'),
        readOnly: true,
      },
      fields: [
        {
          type: 'row',
          fields: [
            { name: 'target', type: 'text', required: true },
            {
              name: 'kind',
              type: 'select',
              required: true,
              options: [
                {
                  label: tr('payment:incomingPayments.allocationSettled'),
                  value: 'settle',
                },
                {
                  label: tr('payment:incomingPayments.allocationCreated'),
                  value: 'create',
                },
                {
                  label: tr('payment:incomingPayments.allocationAttached'),
                  value: 'attach',
                },
              ],
            },
            {
              name: 'amount',
              type: 'number',
              validate: validateWholeAmount,
              required: true,
              min: 1,
            },
          ],
        },
        {
          type: 'row',
          fields: [
            { name: 'collection', type: 'text', required: true, index: true },
            { name: 'doc', type: 'text', required: true, index: true },
            { name: 'entry', type: 'text', index: true },
          ],
        },
      ],
    },
    {
      name: 'allocatedBy',
      type: 'relationship',
      relationTo: slugs.users,
      admin: { position: 'sidebar', readOnly: true },
      // Who confirmed the allocation, not who the payment is about.
      custom: { excludeFromRecordsRegistry: true },
    },
    {
      name: 'allocatedAt',
      type: 'date',
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      name: 'allocatedRule',
      type: 'select',
      options: [
        {
          label: tr('payment:incomingPayments.ruleReportedReference'),
          value: 'reported-reference',
        },
      ],
      admin: {
        condition: (data) => Boolean(data?.allocatedRule),
        description: tr('payment:incomingPayments.ruleDescription'),
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'ignoredReason',
      type: 'text',
      maxLength: 240,
      admin: {
        condition: (data) => data?.status === 'ignored',
        description: tr('payment:incomingPayments.ignoredReasonDescription'),
        readOnly: true,
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'source',
          type: 'text',
          required: true,
          index: true,
          admin: { readOnly: true },
        },
        {
          name: 'sourceKey',
          type: 'text',
          required: true,
          admin: {
            description: tr('payment:incomingPayments.sourceKeyDescription'),
            readOnly: true,
          },
        },
      ],
    },
    {
      name: 'raw',
      type: 'json',
      admin: {
        description: tr('payment:incomingPayments.rawDescription'),
        readOnly: true,
      },
    },
  ],
  timestamps: true,
  // What happened to a payment is on its document: who allocated it, to
  // what, and when.
  versions: false,
})
