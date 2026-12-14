import type { Field, NumberFieldSingleValidation } from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { refuseStaleSaves } from '@pravahaone/shared/payload'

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
import { orderStockField } from '../fields/order-stock'
import { paymentFields } from '../fields/payment'
import { termsAcceptanceFields } from '../fields/terms'
import {
  captureOnFulfillment,
  closeWhenPaidAtPickup,
  mailOnCollected,
  mailOnReady,
  mailOnShipped,
  paidBeforeCollected,
  readyOnlyForPickup,
  requirePhoneForShipping,
  settleAtPickup,
  settleReportWhenPaid,
  stampFulfilledAt,
} from '../hooks/fulfillment'
import {
  settleStatusChange,
  tellStatusCancellation,
} from '../hooks/status-change'
import { giveBackStock } from '../hooks/stock'
import type { ResolvedStoreOptions } from '../options'
import { refundOrderEndpoint } from '../payments/refund'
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
 * decline. When the plugin is `disabled`, a save keeps the order's rules
 * but charges, refunds and mails nothing.
 */
export const ordersOverride =
  ({
    disabled,
    places,
    slugs,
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
      ...withoutAddressGroups(
        withBuyer(defaultCollection.fields, { required: true }),
      ),
      shippingAddressField,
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
        refuseStaleSaves((req) =>
          req.t('store:orders.changedSinceOpened' as never),
        ),
        ...(defaultCollection.hooks?.beforeOperation ?? []),
      ],
      beforeValidate: [
        ...(defaultCollection.hooks?.beforeValidate ?? []),
        buyerFromCustomer,
      ],
      beforeChange: [
        ...(defaultCollection.hooks?.beforeChange ?? []),
        requirePhoneForShipping,
        readyOnlyForPickup,
        settleAtPickup,
        paidBeforeCollected,
        ...(disabled ? [] : [captureOnFulfillment]),
        stampFulfilledAt,
        ...(disabled ? [] : [settleStatusChange]),
        ...(places ? [giveBackStock] : []),
      ],
      afterChange: [
        ...(defaultCollection.hooks?.afterChange ?? []),
        closeWhenPaidAtPickup,
        settleReportWhenPaid,
        ...(disabled
          ? []
          : [
              mailOnShipped,
              mailOnReady,
              mailOnCollected,
              tellStatusCancellation,
            ]),
      ],
    },
    versions: false,
  })

/** The plugin's address fields, by the key of each one's label in its translations. */
const ADDRESS_FIELDS = {
  title: 'addressTitle',
  firstName: 'addressFirstName',
  lastName: 'addressLastName',
  company: 'addressCompany',
  addressLine1: 'addressLine1',
  addressLine2: 'addressLine2',
  city: 'addressCity',
  state: 'addressState',
  postalCode: 'addressPostalCode',
  country: 'addressCountry',
  phone: 'addressPhone',
} as const

/**
 * Where an order is shipped, in the plugin's own address fields. The
 * plugin adds them with its address book, which the store turns off
 * (`addresses: false`), so the module adds them to orders and
 * transactions itself.
 */
const shippingAddressField: Field = {
  name: 'shippingAddress',
  type: 'group',
  fields: Object.entries(ADDRESS_FIELDS).map(([name, key]) => ({
    name,
    type: 'text' as const,
    label: ({ t }) => t(`plugin-ecommerce:${key}` as never),
  })),
  label: tr('store:orders.shippingAddress'),
}

/**
 * The plugin's fields without its address groups (an order's
 * `shippingAddress`, a transaction's `billingAddress`) and the tabs they
 * leave empty: the module adds its own `shippingAddressField`. Payload
 * 4.0.0-beta.14 adds the groups even with `addresses: false`.
 */
// shortcut: Payload 4.0.0-beta.14's `sanitizePluginConfig` turns `addresses: false` into an object, so the groups are added anyway, remove once Payload honors `false`.
const withoutAddressGroups = (fields: Field[]): Field[] =>
  fields.flatMap((field): Field[] => {
    if (
      field.type === 'group' &&
      fieldAffectsData(field) &&
      (field.name === 'shippingAddress' || field.name === 'billingAddress')
    ) {
      return []
    }
    if (field.type !== 'tabs') return [field]
    const tabs = field.tabs
      .map((tab) => ({ ...tab, fields: withoutAddressGroups(tab.fields) }))
      .filter((tab) => tab.fields.length > 0)
    return [{ ...field, tabs }]
  })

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
      ...withoutAddressGroups(
        withBuyer(defaultCollection.fields, { required: false }),
      ),
      shippingAddressField,
      ...termsAcceptanceFields(),
      ...orderLinesFields(weightUnit),
      ...fulfillmentChoiceFields({ places }),
    ],
    versions: false,
  })

/** A cart line's quantity is a whole number of at least one, however it is written. */
const wholeQuantity: NumberFieldSingleValidation = (value, { req }) =>
  (typeof value === 'number' && Number.isInteger(value) && value >= 1) ||
  req.t('store:carts.wholeQuantity' as never)

const wholeQuantities = (fields: Field[]): Field[] =>
  fields.map((field) =>
    field.type === 'array' && field.name === 'items'
      ? {
          ...field,
          fields: field.fields.map((part) =>
            part.type === 'number' && part.name === 'quantity'
              ? ({ ...part, validate: wholeQuantity } as Field)
              : part,
          ),
        }
      : field,
  )

/**
 * A cart is transient and mutated in place; versioning it is churn. The
 * quote endpoint prices the customer's cart for the checkout's estimate.
 */
export const cartsOverride =
  (currencyCode: string): EcommerceOverride =>
  ({ defaultCollection }) => ({
    ...defaultCollection,
    fields: wholeQuantities(defaultCollection.fields),
    endpoints: [
      ...(defaultCollection.endpoints || []),
      quoteEndpoint(currencyCode),
    ],
    versions: false,
  })
