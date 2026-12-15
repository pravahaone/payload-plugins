import type { Description, Field, SelectFieldValidation } from 'payload'

import {
  chargeableAmount,
  getCurrencyOptions,
} from '@pravahaone/payload-payment'
import { isStripeConfigured } from '@pravahaone/payload-payment/stripe'

import { tr } from '../translations/labels'
import {
  getPricingModeOptions,
  getPricingUnitOptions,
  getSettlementOptions,
} from './options'

/**
 * The `pricing` group of a thing people book: a mode, the amounts the mode
 * needs, the unit the amount is multiplied by, and how it is paid. `nights`
 * offers the per-night units and no `suggested` mode, for a stay; `inheritable`
 * adds an `inherit` mode for a price that overrides another's only when set, as
 * an event's lodging price does the stay type's; `vouch` offers staff
 * confirmation of a registration.
 */
export const pricingField = ({
  currency,
  description,
  donationsWithBookings = false,
  inheritable = false,
  name = 'pricing',
  nights = false,
  vouch = false,
}: {
  /** The plugin's currency, a new price's default. */
  currency: string
  description: Description
  /**
   * Whether the price may invite a donation on top of it (the plugin's
   * `donationsWithBookings`).
   */
  donationsWithBookings?: boolean
  inheritable?: boolean
  name?: string
  nights?: boolean
  vouch?: boolean
}): Field => {
  const priced = (
    _data: unknown,
    siblingData: Partial<{ mode?: string }> | undefined,
  ) =>
    siblingData?.mode !== undefined &&
    siblingData?.mode !== 'free' &&
    siblingData?.mode !== 'inherit'
  const offered = getPricingModeOptions().filter(
    (option) =>
      !nights ||
      (typeof option === 'string' ? option : option.value) !== 'suggested',
  )
  const modes = inheritable
    ? [
        { label: tr('reservation:pricing.modes.inherit'), value: 'inherit' },
        ...offered,
      ]
    : offered
  return {
    name,
    type: 'group',
    admin: { description },
    fields: [
      {
        name: 'mode',
        type: 'select',
        required: true,
        defaultValue: inheritable ? 'inherit' : 'free',
        options: modes,
      },
      {
        type: 'row',
        admin: { condition: priced },
        fields: [
          {
            name: 'currency',
            type: 'select',
            defaultValue: currency,
            options: getCurrencyOptions(),
            admin: {
              description: tr('reservation:pricing.currencyDescription'),
              width: '25%',
            },
          },
          {
            name: 'unit',
            type: 'select',
            defaultValue: 'per-person',
            options: getPricingUnitOptions(nights),
            admin: { width: '75%' },
          },
        ],
      },
      {
        type: 'row',
        admin: { condition: priced },
        fields: [
          {
            name: 'amount',
            type: 'number',
            // The currency is the select beside it, in this group.
            validate: chargeableAmount(),
            min: 0,
            admin: {
              description: tr('reservation:pricing.amountDescription'),
            },
          },
          {
            name: 'minimum',
            type: 'number',
            validate: chargeableAmount(),
            min: 0,
            admin: {
              condition: (_data, siblingData) =>
                siblingData?.mode === 'sliding' ||
                siblingData?.mode === 'suggested',
              description: tr('reservation:pricing.minimumDescription'),
            },
          },
          {
            name: 'maximum',
            type: 'number',
            validate: chargeableAmount(),
            min: 0,
            admin: {
              condition: (_data, siblingData) =>
                siblingData?.mode === 'sliding',
              description: tr('reservation:pricing.maximumDescription'),
            },
          },
        ],
      },
      {
        name: 'settlement',
        type: 'select',
        defaultValue: 'on-arrival',
        options: getSettlementOptions(),
        admin: {
          condition: priced,
          description: tr('reservation:pricing.settlementDescription'),
        },
        // Paying now needs Stripe, so it is refused where Stripe is not
        // configured and a booking never waits on a checkout that cannot open.
        validate: ((value, { req }) =>
          value === 'now' && !isStripeConfigured(req.payload)
            ? req.t('reservation:pricing.onlineNotConfigured' as never)
            : true) satisfies SelectFieldValidation,
      },
      {
        name: 'paymentReminderDays',
        type: 'number',
        min: 1,
        admin: {
          condition: (data, siblingData) =>
            priced(data, siblingData) &&
            ((siblingData as { settlement?: string })?.settlement ??
              'on-arrival') === 'on-arrival',
          description: tr('reservation:pricing.paymentReminderDaysDescription'),
          step: 1,
        },
      },
      ...(donationsWithBookings
        ? [
            {
              name: 'invitesDonation',
              type: 'checkbox',
              defaultValue: false,
              admin: {
                // A donation is charged on the booking's own Stripe checkout,
                // so only a price paid now offers one.
                condition: (data: unknown, siblingData: unknown) =>
                  priced(data, siblingData as { mode?: string }) &&
                  (siblingData as { settlement?: string })?.settlement ===
                    'now',
                description: tr(
                  'reservation:pricing.invitesDonationDescription',
                ),
              },
            } satisfies Field,
          ]
        : []),
      ...(vouch
        ? [
            {
              name: 'requiresStaffConfirmation',
              type: 'checkbox',
              defaultValue: false,
              admin: {
                condition: (data: unknown, siblingData: unknown) =>
                  priced(data, siblingData as { mode?: string }) &&
                  ((siblingData as { settlement?: string })?.settlement ??
                    'on-arrival') === 'on-arrival',
                description: tr(
                  'reservation:pricing.requiresStaffConfirmationDescription',
                ),
              },
            } satisfies Field,
          ]
        : []),
    ],
  }
}
