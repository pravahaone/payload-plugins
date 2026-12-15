import type { Field } from 'payload'

import { validateWholeAmount } from '@pravahaone/payload-payment'

import type { WeightUnit } from '../options'
import { COUPONS_SLUG } from '../slugs'
import {
  tr,
  translateWithValues,
  getWeightUnitKey,
} from '../translations/labels'

/** The kinds of discount an order records, one line each. */
const DISCOUNT_KINDS = ['volume', 'coupon'] as const

/**
 * What an order was charged and why, one line each, stored when the order is
 * confirmed: the goods, the discounts taken in order, the tax on what
 * remained, the shipping under the destination's rate and the cart's
 * weight, and the total the card was charged. The same lines sit on the
 * transaction that paid it, so the payment record and the order agree.
 * Amounts are whole numbers in the smallest unit of the currency; the weight
 * is in the store's unit.
 */
export const orderLinesFields = (weightUnit: WeightUnit): Field[] => [
  {
    name: 'lines',
    type: 'group',
    // What the card was charged: the store writes it with access
    // overridden, and no request sets or rewrites it.
    access: { create: () => false, update: () => false },
    admin: {
      description: tr('store:lines.description'),
    },
    fields: [
      {
        type: 'row',
        fields: [
          {
            name: 'subtotal',
            type: 'number',
            validate: validateWholeAmount,
            admin: { width: '50%', readOnly: true },
          },
          {
            name: 'total',
            type: 'number',
            validate: validateWholeAmount,
            admin: { width: '50%', readOnly: true },
          },
        ],
      },
      {
        name: 'discounts',
        type: 'array',
        admin: { readOnly: true },
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'kind',
                type: 'select',
                required: true,
                options: [...DISCOUNT_KINDS],
                admin: { width: '30%' },
              },
              {
                name: 'label',
                type: 'text',
                required: true,
                admin: { width: '30%' },
              },
              {
                name: 'amount',
                type: 'number',
                validate: validateWholeAmount,
                required: true,
                admin: { width: '20%' },
              },
              {
                // A volume tier's percentage, which the order page words.
                name: 'percent',
                type: 'number',
                admin: { width: '20%' },
              },
            ],
          },
          {
            name: 'coupon',
            type: 'relationship',
            relationTo: COUPONS_SLUG,
            admin: { description: tr('store:lines.couponDescription') },
          },
        ],
      },
      {
        name: 'tax',
        type: 'group',
        admin: { readOnly: true },
        fields: [
          {
            type: 'row',
            fields: [
              {
                name: 'rate',
                type: 'number',
                admin: {
                  width: '50%',
                  description: tr('store:lines.taxRateDescription'),
                },
              },
              {
                name: 'amount',
                type: 'number',
                validate: validateWholeAmount,
                admin: { width: '30%' },
              },
              {
                // Inside the prices, so not added to the total.
                name: 'included',
                type: 'checkbox',
                admin: { width: '20%' },
              },
            ],
          },
        ],
      },
      {
        name: 'shipping',
        type: 'group',
        admin: { readOnly: true },
        fields: [
          {
            type: 'row',
            fields: [
              { name: 'label', type: 'text', admin: { width: '40%' } },
              {
                name: 'amount',
                type: 'number',
                validate: validateWholeAmount,
                admin: { width: '30%' },
              },
              {
                name: 'weight',
                type: 'number',
                admin: {
                  width: '30%',
                  description: translateWithValues(
                    'store:lines.weightDescription',
                    {
                      unit: getWeightUnitKey(weightUnit),
                    },
                  ),
                },
              },
            ],
          },
        ],
      },
    ],
  },
]
