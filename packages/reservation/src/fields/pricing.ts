import type { Description, Field, SelectFieldValidation } from 'payload'

import { chargeableAmount, currencyOptions } from '@pravahaone/payload-payment'
import { stripeConfigured } from '@pravahaone/payload-payment/stripe'

import { tr } from '../translations/labels'
import {
  pricingModeOptions,
  pricingUnitOptions,
  settlementOptions,
} from './options'

/**
 * The `pricing` group a bookable thing carries: a
 * mode, the amounts the mode needs, the unit the amount is multiplied by,
 * and how it is settled. `nights: true` offers the per-night units and no
 * `donation` mode, for a stay; `inheritable: true` adds an "inherit" mode for a price that
 * overrides another's only when set, as an event's lodging price
 * overrides the stay type's; `vouch: true` offers a staff confirmation for
 * a registration, which nothing else reviews.
 */
export const pricingField = ({
  currency,
  description,
  gifts = false,
  inheritable = false,
  name = 'pricing',
  nights = false,
  vouch = false,
}: {
  /** The plugin's currency, a new price's default. */
  currency: string
  description: Description
  /** Whether the price may invite a gift beside it (the plugin's `gifts`). */
  gifts?: boolean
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
  // A stay's price is a contribution toward its costs, and what a guest
  // gives beyond it a gift beside it, never one amount called a donation.
  const offered = pricingModeOptions().filter(
    (option) =>
      !nights ||
      (typeof option === 'string' ? option : option.value) !== 'donation',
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
            options: currencyOptions(),
            admin: {
              description: tr('reservation:pricing.currencyDescription'),
              width: '25%',
            },
          },
          {
            name: 'unit',
            type: 'select',
            defaultValue: 'per-person',
            options: pricingUnitOptions(nights),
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
                siblingData?.mode === 'donation',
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
        options: settlementOptions(),
        admin: {
          condition: priced,
          description: tr('reservation:pricing.settlementDescription'),
        },
        // Paying now needs Stripe, so it is refused where Stripe is not
        // configured and a booking never waits on a checkout that cannot open.
        validate: ((value, { req }) =>
          value === 'now' && !stripeConfigured(req.payload)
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
      ...(gifts
        ? [
            {
              name: 'invitesGift',
              type: 'checkbox',
              defaultValue: false,
              admin: {
                // A gift is charged on the booking's own Stripe page, so
                // only a price paid now offers one.
                condition: (data: unknown, siblingData: unknown) =>
                  priced(data, siblingData as { mode?: string }) &&
                  (siblingData as { settlement?: string })?.settlement ===
                    'now',
                description: tr('reservation:pricing.invitesGiftDescription'),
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
