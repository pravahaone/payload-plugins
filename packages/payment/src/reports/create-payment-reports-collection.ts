import type { CollectionConfig } from 'payload'

import { getCurrencyOptions, validateWholeAmount } from '../fields/money'
import type { ResolvedPaymentOptions } from '../options'
import { INCOMING_PAYMENTS_SLUG, PAYMENT_REPORTS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'
import { canReadReports } from './access'
import { reportEndpoints } from './endpoints'
import { staffReportEndpoints } from './staff-endpoints'

/**
 * Where a report stands: waiting, matched to money, withdrawn by the member,
 * or closed by a person.
 */
const REPORT_STATUSES = [
  { label: tr('payment:paymentReports.statusOpen'), value: 'open' },
  { label: tr('payment:paymentReports.statusSettled'), value: 'settled' },
  { label: tr('payment:paymentReports.statusWithdrawn'), value: 'withdrawn' },
  { label: tr('payment:paymentReports.statusClosed'), value: 'closed' },
] as const

/**
 * The `payment-reports` collection: payments members say they sent outside
 * the processor, a Zelle with its transaction number or a check with its
 * number, its bank and the last four digits of its account.
 *
 * A report is a claim and never money: the record it is for shows it while
 * it is open, and it is settled only by the bank's own record (the bank's
 * payment with the same number allocated from the inbox, by a person or by
 * the one rule that allocates without one) or by a person recording the
 * check as received. A donation has no record until then: it is made when
 * the money is. Reports are written through their endpoints only, so what a
 * member may type and what a person may do are each checked in one place.
 */
export const createPaymentReportsCollection = ({
  currency,
  slugMap: slugs,
}: ResolvedPaymentOptions): CollectionConfig => ({
  slug: PAYMENT_REPORTS_SLUG,
  access: {
    create: () => false,
    delete: () => false,
    read: canReadReports,
    update: () => false,
  },
  admin: {
    defaultColumns: [
      'createdAt',
      'title',
      'member',
      'amount',
      'status',
      'notFoundAt',
    ],
    description: tr('payment:paymentReports.collectionDescription'),
    group: groupLabel,
    listSearchableFields: ['title', 'reference', 'payerName'],
    useAsTitle: 'title',
  },
  defaultSort: '-createdAt',
  endpoints: [...reportEndpoints, ...staffReportEndpoints],
  labels: {
    plural: tr('payment:paymentReports.plural'),
    singular: tr('payment:paymentReports.singular'),
  },
  fields: [
    // The acts a person takes on an open report, through its endpoints.
    // Holds no data of its own.
    {
      name: 'act',
      type: 'ui',
      admin: {
        components: { Field: '@pravahaone/payload-payment/client#ReportPanel' },
      },
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'open',
      index: true,
      options: [...REPORT_STATUSES],
      admin: { position: 'sidebar', readOnly: true },
    },
    {
      // The list's title, worded when the report is written.
      name: 'title',
      type: 'text',
      admin: { hidden: true },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'target',
          type: 'text',
          required: true,
          index: true,
          admin: {
            description: tr('payment:paymentReports.targetDescription'),
            readOnly: true,
          },
        },
        {
          name: 'doc',
          type: 'text',
          index: true,
          admin: {
            description: tr('payment:paymentReports.docDescription'),
            readOnly: true,
          },
        },
      ],
    },
    {
      name: 'label',
      type: 'text',
      admin: {
        description: tr('payment:paymentReports.labelDescription'),
        readOnly: true,
      },
    },
    {
      name: 'member',
      type: 'relationship',
      relationTo: slugs.users,
      required: true,
      index: true,
      admin: { readOnly: true },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'method',
          type: 'select',
          required: true,
          options: [
            { label: 'Zelle', value: 'zelle' },
            { label: tr('payment:paymentReports.methodCheck'), value: 'check' },
          ],
          admin: { readOnly: true },
        },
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
            description: tr('payment:paymentReports.amountDescription'),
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
          name: 'reference',
          type: 'text',
          maxLength: 40,
          admin: {
            description: tr('payment:paymentReports.referenceDescription'),
            readOnly: true,
          },
        },
        {
          name: 'payerName',
          type: 'text',
          maxLength: 120,
          admin: {
            condition: (data) => data?.method === 'zelle',
            description: tr('payment:paymentReports.payerNameDescription'),
            readOnly: true,
          },
        },
      ],
    },
    {
      name: 'restIsDonation',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        condition: (data) => Boolean(data?.doc),
        description: tr('payment:paymentReports.restIsDonationDescription'),
        readOnly: true,
      },
    },
    {
      // What a report is matched by: the Zelle number lower-cased, or the
      // check's routing number, account digits and number together.
      name: 'referenceKey',
      type: 'text',
      index: true,
      admin: { hidden: true },
    },
    {
      // The key while the report holds its number (open or settled), else
      // empty: unique, so two reports of one number cannot both hold it.
      name: 'claimKey',
      type: 'text',
      unique: true,
      admin: { hidden: true },
      hooks: {
        beforeChange: [
          ({ data, originalDoc }) => {
            const status = data?.status ?? originalDoc?.status
            return status === 'open' || status === 'settled'
              ? (data?.referenceKey ?? originalDoc?.referenceKey ?? null)
              : null
          },
        ],
      },
    },
    {
      name: 'check',
      type: 'group',
      admin: {
        condition: (data) => data?.method === 'check',
        description: tr('payment:paymentReports.checkDescription'),
        readOnly: true,
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'number',
              type: 'text',
              maxLength: 10,
              label: tr('payment:paymentReports.checkNumber'),
            },
            {
              name: 'routing',
              type: 'text',
              maxLength: 9,
              label: tr('payment:paymentReports.checkRouting'),
            },
            {
              name: 'accountLast4',
              type: 'text',
              maxLength: 4,
              label: tr('payment:paymentReports.checkAccountLast4'),
            },
            {
              name: 'writtenOn',
              type: 'date',
              label: tr('payment:paymentReports.checkWrittenOn'),
              admin: { date: { pickerAppearance: 'dayOnly' } },
            },
            {
              name: 'bank',
              type: 'text',
              maxLength: 80,
              label: tr('payment:paymentReports.checkBank'),
            },
          ],
        },
      ],
    },
    {
      name: 'details',
      type: 'json',
      admin: {
        description: tr('payment:paymentReports.detailsDescription'),
        readOnly: true,
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'incomingPayment',
          type: 'relationship',
          relationTo: INCOMING_PAYMENTS_SLUG,
          admin: {
            description: tr(
              'payment:paymentReports.incomingPaymentDescription',
            ),
            readOnly: true,
          },
        },
        {
          name: 'entry',
          type: 'text',
          admin: {
            description: tr('payment:paymentReports.entryDescription'),
            readOnly: true,
          },
        },
      ],
    },
    {
      name: 'closedReason',
      type: 'text',
      maxLength: 240,
      admin: {
        condition: (data) => data?.status === 'closed',
        description: tr('payment:paymentReports.closedReasonDescription'),
        readOnly: true,
      },
    },
    {
      // When the wait before the report is flagged not found starts: the
      // member's report or their last correction of it, never a note staff
      // added since.
      name: 'reportedAt',
      type: 'date',
      admin: {
        description: tr('payment:paymentReports.reportedAtDescription'),
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'notFoundAt',
      type: 'date',
      admin: {
        condition: (data) => Boolean(data?.notFoundAt),
        description: tr('payment:paymentReports.notFoundAtDescription'),
        position: 'sidebar',
        readOnly: true,
      },
      index: true,
    },
    {
      name: 'resolvedAt',
      type: 'date',
      admin: {
        description: tr('payment:paymentReports.resolvedAtDescription'),
        position: 'sidebar',
        readOnly: true,
      },
    },
    {
      name: 'resolvedBy',
      type: 'relationship',
      relationTo: slugs.users,
      admin: {
        description: tr('payment:paymentReports.resolvedByDescription'),
        position: 'sidebar',
        readOnly: true,
      },
      // Who settled or closed it, not who the report is about.
      custom: { excludeFromRecordsRegistry: true },
    },
    {
      name: 'resolvedRule',
      type: 'text',
      admin: {
        description: tr('payment:paymentReports.resolvedRuleDescription'),
        position: 'sidebar',
        readOnly: true,
      },
    },
  ],
  timestamps: true,
  // What happened to a report is on the report: who settled or closed it,
  // and when.
  versions: false,
})
