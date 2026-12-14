import type {
  CollectionConfig,
  FieldHook,
  NumberFieldValidation,
} from 'payload'
import { number } from 'payload/shared'

import { wholeAmount } from '@pravahaone/payload-payment'

import { canManage } from '../access/predicates'
import { couponKindOptions } from '../fields/options'
import type { ResolvedStoreOptions } from '../options'
import { COUPONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/** A code is matched without regard to case or surrounding space, so it is stored that way. */
const normalizeCode: FieldHook = ({ value }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value

/**
 * A coupon: a code worth a percentage or a fixed
 * amount, redeemable once, a number of times or without limit, inside a
 * validity window. One with a `customer` belongs to that account: it
 * applies itself whenever the account checks out and nobody else can
 * enter it, which is how a standing discount for one person is given
 * without a second mechanism. `redemptions` is counted at confirmation
 * in the order's transaction, never edited by hand; a checkout holds a use
 * of a coupon with a limit from when it opens its payment, so its last
 * use cannot go to two orders (`holdCoupon`).
 */
export const coupons = ({ slugs }: ResolvedStoreOptions): CollectionConfig => ({
  slug: COUPONS_SLUG,
  access: {
    create: canManage,
    delete: canManage,
    read: canManage,
    update: canManage,
  },
  admin: {
    defaultColumns: ['code', 'kind', 'value', 'redemptions', 'active'],
    group: groupLabel,
    useAsTitle: 'code',
  },
  fields: [
    {
      name: 'code',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      hooks: { beforeValidate: [normalizeCode] },
      admin: {
        description: tr('store:coupons.codeDescription'),
      },
    },
    {
      name: 'active',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description: tr('store:coupons.activeDescription'),
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'kind',
          type: 'select',
          required: true,
          defaultValue: 'percent',
          options: couponKindOptions(),
          admin: { width: '50%' },
        },
        {
          name: 'value',
          type: 'number',
          required: true,
          min: 0,
          // A percentage takes off at most the whole; a fixed amount is a
          // whole number of the smallest unit, as a price is.
          validate: ((value, args) =>
            (args.siblingData as { kind?: string } | undefined)?.kind ===
            'percent'
              ? number(value, { ...args, max: 100 })
              : wholeAmount(
                  value as never,
                  args as never,
                )) satisfies NumberFieldValidation,
          admin: {
            width: '50%',
            description: tr('store:coupons.valueDescription'),
          },
        },
      ],
    },
    {
      name: 'maxRedemptions',
      type: 'number',
      min: 1,
      admin: {
        description: tr('store:coupons.maxRedemptionsDescription'),
      },
    },
    {
      name: 'redemptions',
      type: 'number',
      defaultValue: 0,
      // Counted by the server alone: a form opened before an order would
      // otherwise write its older count back.
      access: { update: () => false },
      admin: {
        description: tr('store:coupons.redemptionsDescription'),
        readOnly: true,
      },
    },
    {
      type: 'row',
      fields: [
        {
          name: 'validFrom',
          type: 'date',
          admin: {
            width: '50%',
            description: tr('store:coupons.validFromDescription'),
          },
        },
        {
          name: 'validUntil',
          type: 'date',
          admin: {
            width: '50%',
            description: tr('store:coupons.validUntilDescription'),
          },
        },
      ],
    },
    {
      name: 'customer',
      type: 'relationship',
      relationTo: slugs.users,
      index: true,
      admin: {
        description: tr('store:coupons.customerDescription'),
      },
      // A discount granted to the account, not a record about the person.
      custom: { excludeFromRecordsRegistry: true },
    },
  ],
  versions: false,
})
