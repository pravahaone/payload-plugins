import type { Field } from 'payload'
import { fieldAffectsData, flattenTopLevelFields } from 'payload/shared'

import {
  cancelOrderEndpoint,
  paidAgainEndpoint,
  payAgainEndpoint,
  viewOrderEndpoint,
} from '../endpoints/orders'
import { quoteEndpoint } from '../endpoints/quote'
import { buyerFromCustomer, withBuyer } from '../fields/buyer'
import {
  fulfillmentChoiceFields,
  fulfillmentFields,
} from '../fields/fulfillment'
import { orderLinesFields } from '../fields/order-lines'
import { paymentFields } from '../fields/payment'
import {
  captureOnFulfillment,
  closeWhenPaidAtPickup,
  mailOnCollected,
  mailOnShipped,
  paidBeforeCollected,
  requirePhoneForShipping,
  settleAtPickup,
  settleReportWhenPaid,
  stampFulfilledAt,
} from '../hooks/fulfillment'
import type { ResolvedStoreOptions } from '../options'
import { tr } from '../translations/labels'
import type { EcommerceOverride } from './products'

/**
 * An order is a record: its status (processing, completed, cancelled,
 * refunded) is a field on the live document, not a draft, so it has no
 * versions. It carries its buyer's address, name and language
 * (`withBuyer`), its account where there is one. The module adds the lines
 * the order was charged by, how it was paid as the customer may see it,
 * and how it is fulfilled; the customer's own routes, a guest's by the
 * link's key, show the order, cancel it while pending and pay again after a
 * decline.
 */
export const ordersOverride =
  ({ places, slugs, weightUnit }: ResolvedStoreOptions): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    endpoints: [
      ...(defaultCollection.endpoints || []),
      cancelOrderEndpoint,
      payAgainEndpoint,
      paidAgainEndpoint,
      viewOrderEndpoint,
    ],
    fields: [
      ...withBuyer(defaultCollection.fields, { required: true }),
      ...orderLinesFields(weightUnit),
      ...paymentFields(slugs.users),
      ...fulfillmentFields({ places }),
    ],
    hooks: {
      ...defaultCollection.hooks,
      beforeValidate: [
        ...(defaultCollection.hooks?.beforeValidate ?? []),
        buyerFromCustomer,
      ],
      beforeChange: [
        ...(defaultCollection.hooks?.beforeChange ?? []),
        requirePhoneForShipping,
        settleAtPickup,
        paidBeforeCollected,
        captureOnFulfillment,
        stampFulfilledAt,
      ],
      afterChange: [
        ...(defaultCollection.hooks?.afterChange ?? []),
        closeWhenPaidAtPickup,
        settleReportWhenPaid,
        mailOnShipped,
        mailOnCollected,
      ],
    },
    versions: false,
  })

/** The shipping address in the plugin's own shape: the billing address's fields under another name. */
const shippingAddressField = (fields: Field[]): Field[] => {
  // The plugin's billing address sits in an unnamed tab.
  const billing = flattenTopLevelFields(fields).find(
    (field) => fieldAffectsData(field) && field.name === 'billingAddress',
  )
  return billing?.type === 'group'
    ? [
        {
          ...billing,
          name: 'shippingAddress',
          label: tr('store:orders.shippingAddress'),
        },
      ]
    : []
}

/**
 * A transaction is append-only in the store's own model; version history
 * on top of that is duplication. It carries everything the order it pays
 * for will (the lines, the delivery and the contact), so the order can
 * be written from the transaction alone, whichever of the browser and
 * Stripe's webhook reports the payment first; the money record and the
 * order then agree.
 */
export const transactionsOverride =
  ({ places, weightUnit }: ResolvedStoreOptions): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    fields: [
      ...withBuyer(defaultCollection.fields, { required: false }),
      ...shippingAddressField(defaultCollection.fields),
      ...orderLinesFields(weightUnit),
      ...fulfillmentChoiceFields({ places }),
    ],
    versions: false,
  })

/**
 * A cart is transient and mutated in place; versioning it is churn. The
 * quote endpoint prices the customer's cart for the checkout's estimate.
 */
export const cartsOverride =
  (currencyCode: string): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    endpoints: [
      ...(defaultCollection.endpoints || []),
      quoteEndpoint(currencyCode),
    ],
    versions: false,
  })

/** An address-book entry has no draft workflow. */
export const addressesOverride: EcommerceOverride = ({
  defaultCollection,
}) => ({
  ...defaultCollection,
  versions: false,
})
