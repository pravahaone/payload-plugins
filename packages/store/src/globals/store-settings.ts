import type { GlobalConfig, TextFieldSingleValidation } from 'payload'

import { subdivisionKey } from '@pravahaone/payload-fields/address'
import {
  COUNTRY_CODES,
  countryLabel,
} from '@pravahaone/payload-fields/countries'
import { wholeAmount } from '@pravahaone/payload-payment'

import { canManage } from '../access/predicates'
import type { WeightUnit } from '../options'
import { STORE_SETTINGS_SLUG } from '../slugs'
import { groupLabel, tr, trWith, weightUnitKey } from '../translations/labels'

// The stored enum's order, fixed; named in the panel's language.
const COUNTRY_OPTIONS = COUNTRY_CODES.map((value) => ({
  label: ({ i18n }: { i18n: { language: string } }) =>
    countryLabel(value, i18n.language),
  value,
}))

/** A tax rate's region is a code of its country, as an address is matched on: a name never matches. */
const regionCode: TextFieldSingleValidation = (value, { req, siblingData }) =>
  !value ||
  subdivisionKey(
    String((siblingData as { country?: string }).country ?? ''),
    value,
  )?.toLowerCase() === value.trim().toLowerCase() ||
  req.t('store:storeSettings.regionUnknown' as never)

/**
 * The store's rules, edited by staff: the volume discount tiers, the
 * shipping rates by country and weight, and the tax rates by destination. Read by the server when it prices a
 * checkout; every amount is a whole number in the currency's smallest
 * unit and every weight is in the store's unit. An empty tax table taxes nothing,
 * so a site that has not filled it in charges a zero tax line and
 * nothing else changes.
 */
export const storeSettings = (weightUnit: WeightUnit): GlobalConfig => ({
  slug: STORE_SETTINGS_SLUG,
  access: {
    // Staff read the rules in the admin; the site reads them on the server.
    read: canManage,
    update: canManage,
  },
  admin: {
    group: groupLabel,
  },
  fields: [
    {
      name: 'volumeTiers',
      type: 'array',
      labels: {
        singular: tr('store:storeSettings.tier'),
        plural: tr('store:storeSettings.tiers'),
      },
      admin: {
        description: tr('store:storeSettings.tiersDescription'),
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'threshold',
              type: 'number',
              required: true,
              min: 0,
              admin: {
                width: '50%',
                description: tr('store:storeSettings.thresholdDescription'),
              },
            },
            {
              name: 'percent',
              type: 'number',
              required: true,
              min: 0,
              max: 100,
              admin: { width: '50%' },
            },
          ],
        },
      ],
    },
    {
      name: 'shippingRates',
      type: 'array',
      labels: {
        singular: tr('store:storeSettings.rate'),
        plural: tr('store:storeSettings.rates'),
      },
      admin: {
        description: tr('store:storeSettings.ratesDescription'),
      },
      fields: [
        {
          name: 'label',
          type: 'text',
          // What the customer reads at the checkout, so in their language.
          localized: true,
          required: true,
          admin: {
            description: tr('store:storeSettings.rateLabelDescription'),
          },
        },
        {
          name: 'countries',
          type: 'select',
          hasMany: true,
          options: COUNTRY_OPTIONS,
          admin: {
            description: tr('store:storeSettings.countriesDescription'),
          },
        },
        {
          name: 'freeAbove',
          type: 'number',
          min: 0,
          admin: {
            description: tr('store:storeSettings.freeAboveDescription'),
          },
        },
        {
          name: 'bands',
          type: 'array',
          labels: {
            singular: tr('store:storeSettings.band'),
            plural: tr('store:storeSettings.bands'),
          },
          required: true,
          minRows: 1,
          admin: {
            description: trWith('store:storeSettings.bandsDescription', {
              unit: weightUnitKey(weightUnit),
            }),
          },
          fields: [
            {
              type: 'row',
              fields: [
                {
                  name: 'upTo',
                  type: 'number',
                  required: true,
                  min: 1,
                  admin: {
                    width: '50%',
                    description: trWith(
                      'store:storeSettings.bandUpToDescription',
                      { unit: weightUnitKey(weightUnit) },
                    ),
                  },
                },
                {
                  name: 'amount',
                  type: 'number',
                  validate: wholeAmount,
                  required: true,
                  min: 0,
                  admin: { width: '50%' },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      name: 'pricesIncludeTax',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description: tr('store:storeSettings.pricesIncludeTaxDescription'),
      },
    },
    {
      name: 'taxRates',
      type: 'array',
      labels: {
        singular: tr('store:storeSettings.taxRate'),
        plural: tr('store:storeSettings.taxRates'),
      },
      admin: {
        description: tr('store:storeSettings.taxRatesDescription'),
      },
      fields: [
        {
          type: 'row',
          fields: [
            {
              name: 'country',
              type: 'select',
              required: true,
              options: COUNTRY_OPTIONS,
              admin: { width: '40%' },
            },
            {
              name: 'region',
              type: 'text',
              validate: regionCode,
              admin: {
                width: '25%',
                description: tr('store:storeSettings.regionDescription'),
              },
            },
            {
              name: 'taxClass',
              type: 'text',
              admin: {
                width: '20%',
                description: tr('store:storeSettings.taxClassDescription'),
              },
            },
            {
              name: 'percent',
              type: 'number',
              required: true,
              min: 0,
              max: 100,
              admin: { width: '15%' },
            },
          ],
        },
      ],
    },
  ],
  versions: false,
})
