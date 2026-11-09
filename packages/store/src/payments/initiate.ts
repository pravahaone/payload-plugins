import type Stripe from 'stripe'

import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'
import type { PayloadRequest } from 'payload'
import { email as checkEmail } from 'payload/shared'

import { ensureStripeCustomer, stripeOf } from '@pravahaone/payload-payment'
import { isZoneName } from '@pravahaone/shared'
import { lockRow, refuse, withTransaction } from '@pravahaone/shared/payload'

import type { ShippingAddressInput } from '../lib/fulfillment'
import {
  isFulfillmentRequest,
  resolveFulfillment,
  type FulfillmentRequest,
  type ResolvedFulfillment,
} from '../server/fulfillment'
import { quoteCart } from '../server/quote'
import { CARTS_SLUG } from '../slugs'
import type { Address, Cart, Transaction, User } from '../types'
import { holdCoupon } from './coupon-hold'
import { itemsOf, linesOf } from './lines'
import { resolveRevenueLocation } from './revenue-location'

/**
 * What the checkout sends with `initiatePayment`, beside the ecommerce
 * plugin's own fields.
 */
export type InitiateRequest = {
  contactPhone?: null | string
  coupon?: null | string
  fulfillment: FulfillmentRequest
  /** The language the order is placed in, which its shipping rate's label is kept in. */
  locale?: null | string
  /** The zone the buyer's browser reports, which a guest's mail reads its times on. */
  timeZone?: null | string
}

/** A PaymentIntent the customer has not paid yet can be repriced in place. */
const REPRICEABLE: ReadonlySet<Stripe.PaymentIntent.Status> = new Set([
  'requires_payment_method',
  'requires_confirmation',
  'requires_action',
])

const requestOf = (data: unknown): InitiateRequest => {
  const body = (data ?? {}) as Partial<InitiateRequest>
  if (!isFulfillmentRequest(body.fulfillment)) {
    throw refuse(
      400,
      'store.refusals.fulfillmentNeeded',
      'Choose how the order should reach you.',
    )
  }
  if (
    body.fulfillment.method === 'pickup' &&
    !body.fulfillment.pickupLocationId
  ) {
    throw refuse(
      400,
      'store.refusals.pickupPlaceNeeded',
      'Choose where to collect the order.',
    )
  }
  if (
    body.fulfillment.method === 'ship' &&
    !('addressId' in body.fulfillment) &&
    !('address' in body.fulfillment)
  ) {
    throw refuse(
      400,
      'store.refusals.shipAddressNeeded',
      'Choose the address to ship to.',
    )
  }
  return {
    contactPhone:
      typeof body.contactPhone === 'string' ? body.contactPhone.trim() : '',
    coupon: typeof body.coupon === 'string' ? body.coupon : null,
    fulfillment: body.fulfillment,
    locale: typeof body.locale === 'string' ? body.locale : null,
    timeZone: isZoneName(body.timeZone) ? body.timeZone : null,
  }
}

/** Who the order is for, as the transaction records it and the order copies it. */
export type BuyerRecord = Pick<
  Transaction,
  | 'customer'
  | 'customerEmail'
  | 'customerName'
  | 'deviceTimezone'
  | 'preferredLocale'
>

/**
 * What a checkout must say before a payment is opened: who buys, a
 * delivery that names one of the customer's own addresses, an address
 * given or a location that offers pickup, and a phone for a shipment.
 * Throws the refusal as a 400 with its reason; the adapter and the guard
 * in front of the plugin's endpoint both run it, so the customer reads the
 * reason and the plugin's generic 500 is kept for what nobody foresaw. The
 * buyer is the signed-in customer, or a guest by the address and name they
 * give, in the language the order is placed in.
 */
export const admitInitiate = async ({
  body,
  req,
}: {
  body: unknown
  req: PayloadRequest
}): Promise<{
  buyer: BuyerRecord
  request: InitiateRequest
  resolved: ResolvedFulfillment
  user: null | User
}> => {
  // The customer as the plugin reads them: an app with no generated types
  // gets the fallback rather than Payload's untyped user.
  const user = req.user as null | User
  const request = requestOf(body)
  const buyer = user
    ? {
        customer: user.id,
        customerEmail: user.email,
        customerName: user.name || null,
        deviceTimezone: request.timeZone || null,
        preferredLocale: request.locale || user.preferredLocale || null,
      }
    : guestOf(req, body, request)
  const resolved = await resolveFulfillment({
    customerId: user ? String(user.id) : null,
    payload: req.payload,
    req,
    request: request.fulfillment,
  })
  if (resolved.fulfillment.method === 'ship' && !request.contactPhone) {
    throw refuse(
      400,
      'store.refusals.phoneNeeded',
      'A shipped order needs a contact phone.',
    )
  }
  return { buyer, request, resolved, user }
}

/**
 * Returns a guest buyer by the address and name the checkout gives, with the
 * address in lower case.
 */
const guestOf = (
  req: PayloadRequest,
  body: unknown,
  { locale, timeZone }: InitiateRequest,
): BuyerRecord => {
  const given = (body ?? {}) as Record<string, unknown>
  const text = (value: unknown, longest: number) =>
    typeof value === 'string' ? value.trim().slice(0, longest) : ''
  const customerEmail = text(given.customerEmail, 320).toLowerCase()
  if (checkEmail(customerEmail, { req, required: true } as never) !== true) {
    throw refuse(
      400,
      'store.refusals.emailNeeded',
      'Give the email address the order is sent to.',
    )
  }
  return {
    customer: null,
    customerEmail,
    customerName: text(given.customerName, 200) || null,
    deviceTimezone: timeZone || null,
    preferredLocale: locale || null,
  }
}

/** The address as the order and transaction freeze it, without its own id and owner. */
const shippingAddressOf = (address: Address | ShippingAddressInput) => ({
  title: address.title,
  firstName: address.firstName,
  lastName: address.lastName,
  company: address.company,
  addressLine1: address.addressLine1,
  addressLine2: address.addressLine2,
  city: address.city,
  state: address.state,
  postalCode: address.postalCode,
  country: address.country,
  phone: address.phone,
})

/**
 * The transaction already opened for this cart and not yet paid, if one
 * is: a customer who changes their mind about the delivery or the coupon
 * reprices the same PaymentIntent rather than leaving one pending row per
 * attempt. The cart is the checkout's own, an account's or a guest's.
 */
const pendingTransactionOf = async (
  req: PayloadRequest,
  transactionsSlug: string,
  cartId: string,
): Promise<Transaction | undefined> => {
  const found = await req.payload.find({
    collection: transactionsSlug as 'transactions',
    depth: 0,
    limit: 1,
    pagination: false,
    req,
    sort: '-createdAt',
    where: {
      and: [
        { cart: { equals: cartId } },
        { paymentMethod: { equals: 'stripe' } },
        { status: { equals: 'pending' } },
      ],
    },
    overrideAccess: true,
  })
  return found.docs[0] as Transaction | undefined
}

/**
 * The module's `initiatePayment`: prices the cart
 * exactly as the estimate did (the fulfillment, the coupon, the rules),
 * and opens a PaymentIntent for the order's total, not the cart's
 * subtotal, on the account's Stripe customer, as a hold the fulfillment
 * captures. The transaction it records
 * carries everything the order will: the items, the lines, the delivery
 * and the contact, so the order can be written from it alone when Stripe
 * reports the payment before the browser does. A cart that cannot be
 * completed as chosen (a line without a price, a parcel no rate carries,
 * a shipment without a phone) is refused before Stripe is asked.
 */
export const initiateStorePayment =
  (currencyCode: string): PaymentAdapter['initiatePayment'] =>
  async ({ data, req, transactionsSlug = 'transactions' }) => {
    const {
      buyer,
      request,
      resolved: { address, fulfillment, location },
      user,
    } = await admitInitiate({ body: req.data, req })
    // The cart as the plugin shapes it: an app with no generated types gets
    // the fallback rather than the ecommerce plugin's default cart. A
    // guest's is the one the ecommerce plugin read by its secret.
    const cart = data.cart as unknown as Cart
    const cartId = String(cart.id)
    const customerId = user ? String(user.id) : null

    const priced = await quoteCart({
      cartId,
      couponCode: request.coupon,
      currencyCode,
      customerId,
      fulfillment,
      locale: request.locale,
      payload: req.payload,
      req,
    })
    const total = priced.quote.total
    if (typeof total !== 'number') {
      throw priced.quote.shipping.available
        ? refuse(
            400,
            'store.refusals.itemUnpriced',
            'An item in the cart has no price.',
          )
        : refuse(
            400,
            'store.refusals.cannotShipThere',
            'The cart cannot be shipped to that address.',
          )
    }
    if (total <= 0) {
      throw refuse(
        400,
        'store.refusals.nothingToCharge',
        'There is nothing to charge for this order.',
      )
    }

    // The coupon's hold and the transaction that carries it are written
    // together, under the cart's lock: a second checkout of the cart waits
    // for the first and then takes up its pending transaction.
    return withTransaction(req, async () => {
      await lockRow(req, { collection: CARTS_SLUG, id: cartId })
      await holdCoupon(req, priced, {
        cartId,
        entered: Boolean(request.coupon?.trim()),
      })
      // An account pays as its Stripe customer; a guest as nobody's, the
      // order's own address carrying its mail.
      const stripeCustomerId = user
        ? await ensureStripeCustomer({ payload: req.payload, req, user })
        : undefined
      const stripe = stripeOf(req.payload)
      // Whose revenue an order is: the location that
      // hands it over when it is collected, the main location, which ships,
      // when it is shipped. Said on the payment, with how it is received,
      // where the back office splits one treasury by location. A
      // repriced hold is relabelled with it, so a change of mind before
      // paying is followed.
      const revenueLocation = await resolveRevenueLocation(
        req.payload,
        fulfillment.method === 'pickup' ? location : null,
        req,
      )
      const metadata = {
        cartID: cartId,
        customer: user?.publicId ?? '',
        fulfillment: fulfillment.method,
        paymentType: 'store',
        ...(revenueLocation ? { location: revenueLocation } : {}),
      }

      const pending = await pendingTransactionOf(req, transactionsSlug, cartId)
      let intent: Stripe.PaymentIntent | undefined
      if (pending?.stripe?.paymentIntentID) {
        const current = await stripe.paymentIntents
          .retrieve(pending.stripe.paymentIntentID)
          .catch(() => null)
        if (current && REPRICEABLE.has(current.status)) {
          intent = await stripe.paymentIntents.update(current.id, {
            amount: total,
            metadata,
          })
        }
      }
      if (!intent) {
        // A hold, not a charge: captured when the order ships or is
        // collected, or by the job on the sixth day.
        intent = await stripe.paymentIntents.create({
          amount: total,
          automatic_payment_methods: { enabled: true },
          capture_method: 'manual',
          currency: currencyCode.toLowerCase(),
          ...(stripeCustomerId ? { customer: stripeCustomerId } : {}),
          metadata,
        })
      }

      const record = {
        amount: intent.amount,
        cart: cartId,
        contactPhone: request.contactPhone || undefined,
        currency: currencyCode.toUpperCase() as Transaction['currency'],
        ...buyer,
        fulfillmentMethod: fulfillment.method,
        // What was priced, not the plugin's earlier read of the cart: one
        // changed in between is recorded as it was charged.
        items: itemsOf(priced.cart),
        lines: linesOf({ ...priced.quote, total }, priced.coupon),
        paymentMethod: 'stripe' as const,
        pickupLocation: location?.id,
        shippingAddress: address ? shippingAddressOf(address) : undefined,
        status: 'pending' as const,
        stripe: { customerID: stripeCustomerId, paymentIntentID: intent.id },
      }
      if (pending && pending.stripe?.paymentIntentID === intent.id) {
        await req.payload.update({
          collection: transactionsSlug as 'transactions',
          data: record,
          depth: 0,
          id: pending.id,
          req,
          overrideAccess: true,
        })
      } else {
        await req.payload.create({
          collection: transactionsSlug as 'transactions',
          data: record,
          depth: 0,
          req,
          overrideAccess: true,
        })
      }

      return {
        clientSecret: intent.client_secret ?? '',
        message: 'Payment initiated',
        paymentIntentID: intent.id,
      }
    })
  }
