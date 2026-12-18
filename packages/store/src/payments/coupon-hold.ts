import type { PayloadRequest } from 'payload'

import { getId, getSiteTimezone } from '@pravahaone/shared'
import { lockRow, createRefusalError } from '@pravahaone/shared/payload'

import type { CouponRefusal } from '../lib/pricing'
import {
  getCouponRefusal,
  countHeldCouponUses,
  type CartQuote,
} from '../server/quote'
import { COUPONS_SLUG } from '../slugs'
import type { Coupon, Order, Transaction } from '../types'

/**
 * Returns the refusal of a coupon code, keyed by the message the checkout
 * summary shows for each reason.
 */
const createCouponError = (reason: CouponRefusal) => {
  switch (reason) {
    case 'expired':
      return createRefusalError(
        409,
        'store.summary.refusals.expired',
        'That code has expired.',
      )
    case 'inactive':
      return createRefusalError(
        409,
        'store.summary.refusals.inactive',
        'That code is no longer active.',
      )
    case 'not-yet-valid':
      return createRefusalError(
        409,
        'store.summary.refusals.notYetValid',
        'That code is not valid yet.',
      )
    case 'someone-elses':
      return createRefusalError(
        409,
        'store.summary.refusals.someoneElses',
        'That code belongs to another account.',
      )
    case 'unknown':
      return createRefusalError(
        409,
        'store.summary.refusals.unknown',
        'We do not recognize that code.',
      )
    case 'used-up':
      return createRefusalError(
        409,
        'store.summary.refusals.usedUp',
        'That code has been used as many times as it can be.',
      )
  }
}

/**
 * Refuses a checkout's payment when its coupon cannot apply. A code the
 * customer entered that cannot apply is refused with its reason, never
 * dropped from the price. A coupon with a limit is locked for the request's
 * transaction (`lockRow`) and its uses counted again, held ones included and
 * this cart's aside, so two checkouts cannot both take its last use; the
 * pending transaction the caller then writes holds the use.
 */
export const assertCouponApplies = async (
  req: PayloadRequest,
  { coupon, couponRefusal: reason }: CartQuote,
  { cartId, entered }: { cartId: string; entered: boolean },
): Promise<void> => {
  if (entered && reason) throw createCouponError(reason)
  if (!coupon || typeof coupon.maxRedemptions !== 'number') return
  await lockRow(req, { collection: COUPONS_SLUG, id: coupon.id })
  const current = (await req.payload.findByID({
    collection: COUPONS_SLUG,
    depth: 0,
    id: coupon.id,
    overrideAccess: true,
    req,
  })) as Coupon
  const held = await countHeldCouponUses({
    couponId: coupon.id,
    exceptCart: cartId,
    payload: req.payload,
    req,
  })
  const now = getCouponRefusal(
    current,
    req.user ? String(req.user.id) : null,
    new Date(),
    held,
    getSiteTimezone(req.payload),
  )
  if (now) throw createCouponError(now)
}

/**
 * Returns whether every limited coupon a transaction's lines redeem still
 * has a use for its order, the uses other open checkouts hold counted as
 * spent and this cart's aside. Each such coupon is locked for the request's
 * transaction (`lockRow`), so two orders cannot both take its last use. Only
 * the limit is checked again: a checkout keeps the price it showed.
 */
export const hasCouponUsesLeft = async (
  req: PayloadRequest,
  transaction: Transaction,
): Promise<boolean> => {
  for (const discount of transaction.lines?.discounts ?? []) {
    const couponId = getId(discount.coupon)
    if (!couponId) continue
    const read = () =>
      req.payload.findByID({
        collection: COUPONS_SLUG,
        depth: 0,
        disableErrors: true,
        id: couponId,
        overrideAccess: true,
        req,
      }) as Promise<Coupon | null>
    if (typeof (await read())?.maxRedemptions !== 'number') continue
    await lockRow(req, { collection: COUPONS_SLUG, id: couponId })
    const coupon = await read()
    if (!coupon || typeof coupon.maxRedemptions !== 'number') continue
    const cartId = getId(transaction.cart)
    const held = await countHeldCouponUses({
      couponId,
      exceptCart: cartId === undefined ? undefined : String(cartId),
      payload: req.payload,
      req,
    })
    if ((coupon.redemptions ?? 0) + held >= coupon.maxRedemptions) return false
  }
  return true
}

/**
 * Records one use (`1`) of each coupon an order's lines redeemed, in the
 * order's database transaction, or gives it back (`-1`) in the one that
 * cancels the order. The change is atomic in the database, so two orders
 * redeeming a coupon together both count; the field defaults to `0` and is
 * read-only in the admin panel, so the column is never null.
 */
export const recordCouponRedemptions = async (
  req: PayloadRequest,
  lines: Order['lines'],
  by: -1 | 1,
): Promise<void> => {
  for (const discount of lines?.discounts ?? []) {
    const couponId = getId(discount.coupon)
    if (!couponId) continue
    await req.payload.db.updateOne({
      collection: COUPONS_SLUG,
      data: { redemptions: { $inc: by } },
      options: { atomic: true },
      req,
      where: { id: { equals: couponId } },
    })
  }
}
