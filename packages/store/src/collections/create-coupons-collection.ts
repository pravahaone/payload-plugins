import type {
  CollectionConfig,
  FieldHook,
  NumberFieldValidation,
} from 'payload'
import { number } from 'payload/shared'

import { validateWholeAmount } from '@pravahaone/payload-payment'

import { canManageStoreSettings } from '../access/predicates'
import { getCouponKindOptions } from '../fields/options'
import type { ResolvedStoreOptions } from '../options'
import { COUPONS_SLUG } from '../slugs'
import { groupLabel, tr } from '../translations/labels'

/**
 * Stores a code trimmed and in upper case, since codes match without regard
 * to case or surrounding space.
 */
const normalizeCode: FieldHook = ({ value }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value

/**
 * The `coupons` collection: codes worth a percentage or a fixed amount,
 * redeemable once, a number of times or without limit, inside a validity
 * window. A coupon with a `customer` belongs to that account: it applies
 * itself whenever the account checks out and nobody else can enter it.
 *
 * `redemptions` is counted when an order is recorded, in the same database
 * transaction, and never edited by hand. A checkout holds a use of a limited
 * coupon from when it opens its payment, so its last use cannot go to two
 * orders (`assertCouponApplies`).
 */
export const createCouponsCollection = ({
  slugMap: slugs,
}: ResolvedStoreOptions): CollectionConfig => ({
  slug: COUPONS_SLUG,
  access: {
    create: canManageStoreSettings,
    delete: canManageStoreSettings,
    read: canManageStoreSettings,
    update: canManageStoreSettings,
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
          options: getCouponKindOptions(),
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
              : validateWholeAmount(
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
