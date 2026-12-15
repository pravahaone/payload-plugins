import type { Field, NumberFieldSingleValidation } from 'payload'

import { assertNoStaleSave } from '@pravahaone/shared/payload'

import {
  cancelOrderEndpoint,
  paidAgainEndpoint,
  payAgainEndpoint,
  viewOrderEndpoint,
} from '../endpoints/orders'
import { createQuoteEndpoint } from '../endpoints/quote'
import { setBuyerFromCustomer, addBuyerFields } from '../fields/buyer'
import {
  fulfillmentChoiceFields,
  fulfillmentFields,
} from '../fields/fulfillment'
import { orderLinesFields } from '../fields/order-lines'
import { orderStockField } from '../fields/order-stock'
import { paymentFields } from '../fields/payment'
import { termsAcceptanceFields } from '../fields/terms'
import {
  captureOnFulfillment,
  closeTransactionOnPickupPayment,
  sendCollectedEmailOnChange,
  sendReadyEmailOnChange,
  sendShippedEmailOnChange,
  assertCanFulfillOrder,
  assertCanMarkOrderReady,
  assertPhoneForShipping,
  setPickupPaymentStatus,
  settleReportWhenPaid,
  setFulfilledAt,
} from '../hooks/fulfillment'
import {
  settleStatusChange,
  sendManualCancellationNotice,
} from '../hooks/status-change'
import { restoreStock } from '../hooks/stock'
import type { ResolvedStoreOptions } from '../options'
import { refundOrderEndpoint } from '../payments/refund'
import type { EcommerceOverride } from './products'

/**
 * Returns the override of the ecommerce plugin's `orders` collection. An
 * order carries its buyer's address, name and language, and its account
 * where there is one; this plugin adds the lines it was charged by, its
 * payment as the customer may see it, and its fulfillment. Its endpoints let
 * the customer, or a guest by the link's key, view the order, cancel it while
 * pending and pay again after a decline.
 *
 * An order keeps no versions: its status is a field of the live document,
 * not a draft. When the plugin is `disabled`, a save keeps the order's rules
 * but charges, refunds and mails nothing.
 */
export const ordersOverride =
  ({
    disabled,
    places,
    slugMap: slugs,
    weightUnit,
  }: ResolvedStoreOptions): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    endpoints: [
      ...(defaultCollection.endpoints || []),
      cancelOrderEndpoint,
      payAgainEndpoint,
      refundOrderEndpoint,
      paidAgainEndpoint,
      viewOrderEndpoint,
    ],
    fields: [
      ...addBuyerFields(defaultCollection.fields, { required: true }),
      ...termsAcceptanceFields(),
      ...orderLinesFields(weightUnit),
      ...paymentFields(slugs.users),
      ...fulfillmentFields({ places }),
      ...(places ? [orderStockField()] : []),
    ],
    hooks: {
      ...defaultCollection.hooks,
      // A save from a form opened before a payment, a cancellation or a
      // webhook changed the order would write the old order back.
      beforeOperation: [
        assertNoStaleSave((req) =>
          req.t('store:orders.changedSinceOpened' as never),
        ),
        ...(defaultCollection.hooks?.beforeOperation ?? []),
      ],
      beforeValidate: [
        ...(defaultCollection.hooks?.beforeValidate ?? []),
        setBuyerFromCustomer,
      ],
      beforeChange: [
        ...(defaultCollection.hooks?.beforeChange ?? []),
        assertPhoneForShipping,
        assertCanMarkOrderReady,
        setPickupPaymentStatus,
        assertCanFulfillOrder,
        ...(disabled ? [] : [captureOnFulfillment]),
        setFulfilledAt,
        ...(disabled ? [] : [settleStatusChange]),
        ...(places ? [restoreStock] : []),
      ],
      afterChange: [
        ...(defaultCollection.hooks?.afterChange ?? []),
        closeTransactionOnPickupPayment,
        settleReportWhenPaid,
        ...(disabled
          ? []
          : [
              sendShippedEmailOnChange,
              sendReadyEmailOnChange,
              sendCollectedEmailOnChange,
              sendManualCancellationNotice,
            ]),
      ],
    },
    versions: false,
  })

/**
 * Returns the override of the ecommerce plugin's `transactions` collection,
 * which keeps no versions. A transaction carries everything its order will
 * (the lines, the delivery and the contact), so the order can be written
 * from the transaction alone, whichever of the browser and Stripe's webhook
 * reports the payment first. The shipping address is its `billingAddress`,
 * the one address group the ecommerce plugin gives a transaction, which the
 * order copies to its `shippingAddress`.
 */
export const transactionsOverride =
  ({ places, weightUnit }: ResolvedStoreOptions): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    fields: [
      ...addBuyerFields(defaultCollection.fields, { required: false }),
      ...termsAcceptanceFields(),
      ...orderLinesFields(weightUnit),
      ...fulfillmentChoiceFields({ places }),
    ],
    versions: false,
  })

/** Validates a cart line's quantity: a whole number of at least one. */
const validateQuantity: NumberFieldSingleValidation = (value, { req }) =>
  (typeof value === 'number' && Number.isInteger(value) && value >= 1) ||
  req.t('store:carts.wholeQuantity' as never)

const wholeQuantities = (fields: Field[]): Field[] =>
  fields.map((field) =>
    field.type === 'array' && field.name === 'items'
      ? {
          ...field,
          fields: field.fields.map((part) =>
            part.type === 'number' && part.name === 'quantity'
              ? ({ ...part, validate: validateQuantity } as Field)
              : part,
          ),
        }
      : field,
  )

/**
 * Returns the override of the ecommerce plugin's `carts` collection: whole
 * quantities, the quote endpoint that prices the cart for the checkout, and
 * no versions, since a cart changes in place.
 */
export const cartsOverride =
  (currencyCode: string): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    fields: wholeQuantities(defaultCollection.fields),
    endpoints: [
      ...(defaultCollection.endpoints || []),
      createQuoteEndpoint(currencyCode),
    ],
    versions: false,
  })
