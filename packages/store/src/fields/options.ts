import type { Option, OptionObject } from 'payload'

import { COUPON_KINDS, type CouponKind } from '../lib/coupons'
import {
  FULFILLMENT_METHODS,
  FULFILLMENT_STATUSES,
  type FulfillmentMethod,
  type FulfillmentStatus,
} from '../lib/fulfillment'
import { PAYMENT_STATUSES, type PaymentStatus } from '../lib/hold'
import {
  IDENTIFIER_TYPE_OPTIONS,
  type IdentifierType,
} from '../lib/identifiers'
import { SCAN_CODE_FORMATS, type ScanCodeFormat } from '../lib/scan-code'
import type { StoreTranslationKeys } from '../translations'
import { tr } from '../translations/labels'

const METHOD_KEYS = {
  pickup: 'store:fulfillment.methods.pickup',
  ship: 'store:fulfillment.methods.ship',
} as const satisfies Record<FulfillmentMethod, StoreTranslationKeys>

const FULFILLMENT_STATUS_KEYS = {
  collected: 'store:fulfillment.statuses.collected',
  pending: 'store:fulfillment.statuses.pending',
  ready: 'store:fulfillment.statuses.ready',
  shipped: 'store:fulfillment.statuses.shipped',
} as const satisfies Record<FulfillmentStatus, StoreTranslationKeys>

const PAYMENT_STATUS_KEYS = {
  authorized: 'store:payment.statuses.authorized',
  due: 'store:payment.statuses.due',
  failed: 'store:payment.statuses.failed',
  paid: 'store:payment.statuses.paid',
  partiallyRefunded: 'store:payment.statuses.partiallyRefunded',
  refunded: 'store:payment.statuses.refunded',
  released: 'store:payment.statuses.released',
} as const satisfies Record<PaymentStatus, StoreTranslationKeys>

const IDENTIFIER_TYPE_KEYS = {
  asin: 'store:identifiers.types.asin',
  ean: 'store:identifiers.types.ean',
  gtin: 'store:identifiers.types.gtin',
  isbn: 'store:identifiers.types.isbn',
  mpn: 'store:identifiers.types.mpn',
  other: 'store:identifiers.types.other',
  upc: 'store:identifiers.types.upc',
} as const satisfies Record<IdentifierType, StoreTranslationKeys>

const SCAN_CODE_FORMAT_KEYS = {
  code128: 'store:scanCode.formats.code128',
  ean13: 'store:scanCode.formats.ean13',
  qr: 'store:scanCode.formats.qr',
  'upc-a': 'store:scanCode.formats.upcA',
} as const satisfies Record<ScanCodeFormat, StoreTranslationKeys>

const COUPON_KIND_KEYS = {
  fixed: 'store:coupons.kinds.fixed',
  percent: 'store:coupons.kinds.percent',
} as const satisfies Record<CouponKind, StoreTranslationKeys>

/**
 * Returns the admin panel's select options for a value list in `lib/`, each
 * labeled by its translation key, so a select and a page agree on the values
 * and differ only in who words them.
 */
const worded = <V extends string>(
  values: readonly V[],
  keys: Record<V, StoreTranslationKeys>,
): OptionObject[] => values.map((value) => ({ label: tr(keys[value]), value }))

export const getFulfillmentMethodOptions = (): OptionObject[] =>
  worded(FULFILLMENT_METHODS, METHOD_KEYS)
export const getFulfillmentStatusOptions = (): Option[] =>
  worded(FULFILLMENT_STATUSES, FULFILLMENT_STATUS_KEYS)
export const getPaymentStatusOptions = (): Option[] =>
  worded(PAYMENT_STATUSES, PAYMENT_STATUS_KEYS)
export const getIdentifierTypeOptions = (): Option[] =>
  worded(
    IDENTIFIER_TYPE_OPTIONS.map((option) => option.value),
    IDENTIFIER_TYPE_KEYS,
  )
export const getScanCodeFormatOptions = (): Option[] =>
  worded(SCAN_CODE_FORMATS, SCAN_CODE_FORMAT_KEYS)
export const getCouponKindOptions = (): Option[] =>
  worded(COUPON_KINDS, COUPON_KIND_KEYS)
