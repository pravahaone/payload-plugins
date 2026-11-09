import type { PayloadRequest } from 'payload'

import { lockRow } from '@pravahaone/shared/payload'
import { refuse } from '@pravahaone/shared/payload'

import type { CouponRefusal } from '../lib/pricing'
import { couponRefusal, heldUses, type CartQuote } from '../server/quote'
import { COUPONS_SLUG } from '../slugs'
import type { Coupon } from '../types'

/**
 * Returns the refusal of a coupon code, keyed by the message the checkout
 * summary shows for each reason.
 */
const refused = (reason: CouponRefusal) => {
  switch (reason) {
    case 'expired':
      return refuse(
        409,
        'store.summary.refusals.expired',
        'That code has expired.',
      )
    case 'inactive':
      return refuse(
        409,
        'store.summary.refusals.inactive',
        'That code is no longer active.',
      )
    case 'not-yet-valid':
      return refuse(
        409,
        'store.summary.refusals.notYetValid',
        'That code is not valid yet.',
      )
    case 'someone-elses':
      return refuse(
        409,
        'store.summary.refusals.someoneElses',
        'That code belongs to another account.',
      )
    case 'unknown':
      return refuse(
        409,
        'store.summary.refusals.unknown',
        'We do not recognize that code.',
      )
    case 'used-up':
      return refuse(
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
export const holdCoupon = async (
  req: PayloadRequest,
  { coupon, couponRefusal: reason }: CartQuote,
  { cartId, entered }: { cartId: string; entered: boolean },
): Promise<void> => {
  if (entered && reason) throw refused(reason)
  if (!coupon || typeof coupon.maxRedemptions !== 'number') return
  await lockRow(req, { collection: COUPONS_SLUG, id: coupon.id })
  const current = (await req.payload.findByID({
    collection: COUPONS_SLUG,
    depth: 0,
    id: coupon.id,
    overrideAccess: true,
    req,
  })) as Coupon
  const held = await heldUses({
    couponId: coupon.id,
    exceptCart: cartId,
    payload: req.payload,
    req,
  })
  const now = couponRefusal(
    current,
    req.user ? String(req.user.id) : null,
    new Date(),
    held,
  )
  if (now) throw refused(now)
}
