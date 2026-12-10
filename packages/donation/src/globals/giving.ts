import type { Field, TextFieldSingleValidation } from 'payload'

import { wholeAmount } from '@pravahaone/payload-payment'

import { DEFAULT_PROCESSING_FEE_RATES } from '../lib/processing-fee'
import { LOCATIONS_SLUG } from '../slugs'
import { tr } from '../translations/labels'

/**
 * Ways to give that are not ways to pay: employer
 * matching, a giving platform that is the charity of record, donations of stock,
 * a donation in a will. None is ever how a stay or an order is paid, and none is
 * a method on a ledger row: a matched donation arrives as its payer's check or
 * transfer. They are this module's, added to core's `payment-instructions`
 * global so that where money is sent is kept in one place, by whoever may
 * say where money is sent (`payment.managePaymentInstructions`).
 */
const GIVING_KINDS = [
  {
    label: tr('donation:giving.kindEmployerMatching'),
    value: 'employer-matching',
  },
  { label: tr('donation:giving.kindGivingPlatform'), value: 'giving-platform' },
  { label: tr('donation:giving.kindSecurities'), value: 'securities' },
  { label: tr('donation:giving.kindBequest'), value: 'bequest' },
] as const

export type GivingKind = (typeof GIVING_KINDS)[number]['value']

type Row = { kind?: GivingKind | null }

const shownFor =
  (...kinds: GivingKind[]) =>
  (_data: unknown, sibling: Row | undefined): boolean =>
    Boolean(sibling?.kind) && kinds.includes(sibling!.kind!)

const httpsLink: TextFieldSingleValidation = (value, { req }) =>
  !value?.trim() || /^https:\/\//i.test(value.trim())
    ? true
    : req.t('donation:giving.linkHttps' as never)

const whenOffered = (_data: unknown, sibling: { offered?: boolean | null }) =>
  sibling?.offered !== false

/** What the donation module adds to core's global. */
export const givingFields = (places: boolean): Field[] => [
  {
    name: 'processingFee',
    type: 'group',
    label: tr('donation:giving.processingFee'),
    admin: {
      description: tr('donation:giving.processingFeeDescription'),
    },
    fields: [
      {
        name: 'offered',
        type: 'checkbox',
        defaultValue: true,
        label: tr('donation:giving.processingFeeOffered'),
      },
      {
        type: 'row',
        fields: [
          {
            name: 'percent',
            type: 'number',
            defaultValue: DEFAULT_PROCESSING_FEE_RATES.percent,
            max: 20,
            min: 0,
            label: tr('donation:giving.processingFeePercent'),
            admin: {
              condition: whenOffered,
              description: tr(
                'donation:giving.processingFeePercentDescription',
              ),
              step: 0.01,
            },
          },
          {
            name: 'fixed',
            type: 'number',
            validate: wholeAmount,
            defaultValue: DEFAULT_PROCESSING_FEE_RATES.fixed,
            min: 0,
            label: tr('donation:giving.processingFeeFixed'),
            admin: {
              condition: whenOffered,
              description: tr('donation:giving.processingFeeFixedDescription'),
              step: 1,
            },
          },
          {
            name: 'recurringPercent',
            type: 'number',
            defaultValue: DEFAULT_PROCESSING_FEE_RATES.recurringPercent,
            max: 20,
            min: 0,
            label: tr('donation:giving.processingFeeRecurringPercent'),
            admin: {
              condition: whenOffered,
              description: tr(
                'donation:giving.processingFeeRecurringPercentDescription',
              ),
              step: 0.01,
            },
          },
        ],
      },
    ],
  },
  {
    name: 'givingIntroduction',
    type: 'textarea',
    localized: true,
    admin: {
      description: tr('donation:giving.introductionDescription'),
    },
  },
  {
    name: 'givingWays',
    type: 'array',
    labels: {
      plural: tr('donation:giving.ways'),
      singular: tr('donation:giving.way'),
    },
    admin: {
      description: tr('donation:giving.waysDescription'),
    },
    fields: [
      {
        name: 'kind',
        type: 'select',
        options: [...GIVING_KINDS],
        required: true,
      },
      {
        name: 'name',
        type: 'text',
        admin: {
          condition: shownFor('employer-matching', 'giving-platform'),
          description: tr('donation:giving.nameDescription'),
        },
      },
      {
        name: 'link',
        type: 'text',
        // Few fields are compulsory; a giving platform means nothing
        // without where to give through it.
        validate: ((value, options) => {
          const row = options.siblingData as Row
          if (row?.kind === 'giving-platform' && !value?.trim()) {
            return options.req.t('donation:giving.platformNeedsLink' as never)
          }
          return httpsLink(value, options)
        }) satisfies TextFieldSingleValidation,
        admin: {
          condition: shownFor('employer-matching', 'giving-platform'),
        },
      },
      {
        name: 'contact',
        type: 'text',
        admin: {
          condition: shownFor('securities', 'bequest'),
          description: tr('donation:giving.contactDescription'),
        },
      },
      {
        name: 'note',
        type: 'textarea',
        localized: true,
        admin: {
          description: tr('donation:giving.noteDescription'),
        },
      },
    ],
  },
  // Where the site has locations, a location's own PayPal link.
  ...(places
    ? [
        {
          name: 'paypalByLocation',
          type: 'array',
          // Named, or the versions table's index on its parent is 65 characters
          // and Postgres cuts it to 63 without a word.
          dbName: 'payment_instructions_paypal_links',
          // Core's rows name no location: this module knows locations and core
          // does not.
          labels: {
            plural: tr('donation:giving.paypalLinks'),
            singular: tr('donation:giving.paypalLink'),
          },
          admin: {
            description: tr('donation:giving.paypalByLocationDescription'),
          },
          fields: [
            {
              name: 'location',
              type: 'relationship',
              relationTo: LOCATIONS_SLUG,
              required: true,
              admin: {
                description: tr('donation:giving.linkLocationDescription'),
              },
            },
            {
              name: 'link',
              type: 'text',
              required: true,
              validate: httpsLink,
            },
          ],
        } satisfies Field,
      ]
    : []),
]
