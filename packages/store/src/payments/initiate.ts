import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'
import type { PayloadRequest } from 'payload'
import { email as checkEmail } from 'payload/shared'

import {
  ensureStripeCustomer,
  stripeSiteMark,
} from '@pravahaone/payload-payment/stripe'
import { isZoneName } from '@pravahaone/shared'
import {
  defaultLocaleOf,
  isSiteLocale,
  lockRow,
  refuse,
  withTransaction,
} from '@pravahaone/shared/payload'

import type { ShippingAddressInput } from '../lib/fulfillment'
import { checkoutPath } from '../lib/routes'
import { storeOptions } from '../options'
import {
  isFulfillmentRequest,
  resolveFulfillment,
  type FulfillmentRequest,
  type ResolvedFulfillment,
} from '../server/fulfillment'
import { quoteCart, type CartQuote } from '../server/quote'
import { stockSuffices } from '../server/stock'
import { CARTS_SLUG } from '../slugs'
import type { Cart, Transaction, User } from '../types'
import { soldOut } from './confirm'
import { holdCoupon } from './coupon-hold'
import { storeStripe } from './hold'
import { itemsOf, linesOf, stripeLineOf } from './lines'
import { resolveRevenueLocation } from './revenue-location'

/**
 * What the checkout sends with `initiatePayment`, beside the ecommerce
 * plugin's own fields.
 */
type InitiateRequest = {
  /** Whether the buyer accepts the app's terms of use; only `true` does. */
  acceptedTerms?: boolean
  contactPhone?: null | string
  coupon?: null | string
  fulfillment: FulfillmentRequest
  /** What the buyer wants the store to know, up to 500 characters. */
  note?: null | string
  /**
   * The language the order is placed in, in which its shipping rate's label
   * is kept.
   */
  locale?: null | string
  /**
   * The time zone the buyer's browser reports, in which a guest's emails
   * show times.
   */
  timeZone?: null | string
}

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
    acceptedTerms: body.acceptedTerms === true,
    contactPhone:
      typeof body.contactPhone === 'string' ? body.contactPhone.trim() : '',
    coupon: typeof body.coupon === 'string' ? body.coupon : null,
    fulfillment: body.fulfillment,
    locale: typeof body.locale === 'string' ? body.locale : null,
    note: typeof body.note === 'string' ? body.note.trim().slice(0, 500) : '',
    timeZone: isZoneName(body.timeZone) ? body.timeZone : null,
  }
}

/** Who the order is for, as the transaction records it for the order. */
type BuyerRecord = Pick<
  Transaction,
  | 'customer'
  | 'customerEmail'
  | 'customerName'
  | 'deviceTimezone'
  | 'preferredLocale'
>

/**
 * The terms acceptance a transaction carries to its order; all empty where
 * no terms are published.
 */
type TermsRecord = Pick<
  Transaction,
  'termsAcceptedAt' | 'termsAcceptedVersion' | 'termsAcceptedVersionId'
>

/** What an admitted checkout says: who buys, how, on what terms, as whom. */
type Admitted = {
  buyer: BuyerRecord
  request: InitiateRequest
  resolved: ResolvedFulfillment
  terms: TermsRecord
  user: null | User
}

/**
 * Each request's checked checkout, worked out once: the guard and the
 * adapter both ask for it.
 */
const admitted = new WeakMap<PayloadRequest, Promise<Admitted>>()

/**
 * The transaction a priced checkout opens, before the adapter adds its own
 * fields.
 */
export type CheckoutRecord = BuyerRecord &
  TermsRecord &
  Pick<
    Transaction,
    | 'amount'
    | 'cart'
    | 'contactPhone'
    | 'currency'
    | 'fulfillmentMethod'
    | 'items'
    | 'lines'
    | 'note'
    | 'pickupLocation'
    | 'status'
  >

/**
 * Checks what a checkout must give before a payment is opened: who buys, a
 * delivery that names one of the customer's own addresses, an address given
 * or a location that offers pickup, a phone for a shipment, and the buyer's
 * acceptance while the app has terms published, whose version is read here
 * and never taken from the request. The buyer is the signed-in customer, or
 * a guest by the address and name they give.
 *
 * Throws the refusal as a 400 with its reason; the adapter and the guard in
 * front of the ecommerce plugin's endpoint both run it, so the customer
 * reads the reason and the ecommerce plugin's generic 500 is kept for what
 * nobody foresaw. Asked again on the same request, it returns what it found
 * the first time.
 */
export const admitInitiate = ({
  body,
  req,
}: {
  body: unknown
  req: PayloadRequest
}): Promise<Admitted> => {
  const known = admitted.get(req)
  if (known) return known
  const admission = admit(body, req)
  admitted.set(req, admission)
  return admission
}

const admit = async (body: unknown, req: PayloadRequest): Promise<Admitted> => {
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
  const published = await storeOptions(req.payload).currentTermsVersion(
    req.payload,
  )
  if (published && !request.acceptedTerms) {
    throw refuse(
      400,
      'store.refusals.termsNeeded',
      'Accept the terms of use to place the order.',
    )
  }
  const terms: TermsRecord = {
    termsAcceptedAt: published ? new Date().toISOString() : null,
    termsAcceptedVersion: published?.version ?? null,
    termsAcceptedVersionId: published ? String(published.versionId) : null,
  }
  return { buyer, request, resolved, terms, user }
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
const shippingAddressOf = (address: ShippingAddressInput) => ({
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
 * Returns the transaction already opened for this cart by a payment method
 * and not yet made an order, if there is one: a customer who comes back from
 * Stripe's page and changes the delivery or the coupon reprices the same
 * transaction rather than leaving one pending transaction per attempt. The
 * cart is the checkout's own, an account's or a guest's.
 */
export const pendingTransactionOf = async (
  req: PayloadRequest,
  transactionsSlug: string,
  cartId: string,
  method: string,
): Promise<Transaction | undefined> => {
  const found = await req.payload.findOne({
    collection: transactionsSlug as 'transactions',
    depth: 0,
    req,
    sort: '-createdAt',
    where: {
      and: [
        { cart: { equals: cartId } },
        { paymentMethod: { equals: method } },
        { status: { equals: 'pending' } },
        { order: { exists: false } },
      ],
    },
    overrideAccess: true,
  })
  return (found as null | Transaction) ?? undefined
}

/**
 * Refuses, under the cart's lock, a checkout of a cart that is already an
 * order: a page left open in another tab would charge for it again.
 */
export const refuseOrderedCart = async (
  req: PayloadRequest,
  cartId: string,
): Promise<void> => {
  const cart = (await req.payload.findByID({
    collection: CARTS_SLUG,
    depth: 0,
    disableErrors: true,
    id: cartId,
    overrideAccess: true,
    req,
    select: { purchasedAt: true },
  })) as null | { purchasedAt?: null | string }
  if (cart?.purchasedAt) {
    throw refuse(
      409,
      'store.refusals.cartOrdered',
      'This cart is already an order. Your orders show it.',
    )
  }
}

/**
 * Prices a checkout and refuses one that cannot be paid: an item with no
 * price, a parcel no rate carries, nothing to charge, or an item out of
 * stock where it is collected or shipped from. Both payment adapters ask it,
 * and add their own fields to the transaction `record` it returns.
 */
export const priceCheckout = async ({
  buyer,
  cartId,
  currencyCode,
  customerId,
  fulfillment,
  location,
  req,
  request,
  terms,
}: {
  buyer: Admitted['buyer']
  cartId: string
  currencyCode: string
  customerId: null | string
  fulfillment: Admitted['resolved']['fulfillment']
  location: Admitted['resolved']['location']
  req: PayloadRequest
  request: Admitted['request']
  terms: Admitted['terms']
}): Promise<{ priced: CartQuote; record: CheckoutRecord; total: number }> => {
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
  // Refused here, before a payment, while the refusal is simple; the order
  // takes its items under their documents' locks when it is placed.
  if (
    !(await stockSuffices(
      req,
      priced.cart.items ?? [],
      fulfillment.method === 'pickup' ? (location?.id ?? null) : null,
    ))
  ) {
    throw soldOut()
  }
  const record: CheckoutRecord = {
    amount: total,
    cart: cartId,
    contactPhone: request.contactPhone || undefined,
    currency: currencyCode.toUpperCase() as Transaction['currency'],
    ...buyer,
    fulfillmentMethod: fulfillment.method,
    // What was priced, not the plugin's earlier read of the cart: one
    // changed in between is recorded as it was charged.
    items: itemsOf(priced.cart),
    lines: linesOf({ ...priced.quote, total }, priced.coupon),
    note: request.note || undefined,
    pickupLocation: location?.id,
    status: 'pending',
    ...terms,
  }
  return { priced, record, total }
}

/**
 * The module's `initiatePayment`: prices the cart exactly as the estimate
 * did (the fulfillment, the coupon, the rules), and opens a Stripe
 * Checkout session for the order's total, not the cart's subtotal, on the
 * account's Stripe customer, as a hold the fulfillment captures. The
 * transaction it records carries everything the order will: the items, the
 * lines, the delivery and the contact, so the order can be written from it
 * alone when Stripe reports the payment before the browser does. The
 * session and its PaymentIntent name the transaction in their metadata,
 * which is how the payment finds it. A cart that cannot be completed as
 * chosen (a line without a price, a parcel no rate carries, a shipment
 * without a phone) is refused before Stripe is asked.
 */
export const initiateStorePayment =
  (currencyCode: string): PaymentAdapter['initiatePayment'] =>
  async ({ data, req, transactionsSlug = 'transactions' }) => {
    const {
      buyer,
      request,
      resolved: { address, fulfillment, location },
      terms,
      user,
    } = await admitInitiate({ body: req.data, req })
    // The cart as the plugin shapes it: an app with no generated types gets
    // the fallback rather than the ecommerce plugin's default cart. A
    // guest's is the one the ecommerce plugin read by its secret.
    const cart = data.cart as unknown as Cart
    const cartId = String(cart.id)
    const customerId = user ? String(user.id) : null

    const {
      priced,
      record: common,
      total,
    } = await priceCheckout({
      buyer,
      cartId,
      currencyCode,
      customerId,
      fulfillment,
      location,
      req,
      request,
      terms,
    })
    const locale = isSiteLocale(req.payload, request.locale)
      ? request.locale
      : defaultLocaleOf(req.payload)
    const checkoutUrl = `${req.payload.config.serverURL}${checkoutPath(locale)}`

    // An account pays as its Stripe customer; a guest as Stripe's guest,
    // at the address the order's mail goes to. Kept before the checkout's
    // write, so a checkout that fails after does not lose the customer.
    const stripeCustomerId = user
      ? await ensureStripeCustomer({ payload: req.payload, req, user })
      : undefined

    // The coupon's hold and the transaction that carries it are written
    // together, under the cart's lock: a second checkout of the cart waits
    // for the first and then takes up its pending transaction.
    return withTransaction(req, async () => {
      await lockRow(req, { collection: CARTS_SLUG, id: cartId })
      await refuseOrderedCart(req, cartId)
      await holdCoupon(req, priced, {
        cartId,
        entered: Boolean(request.coupon?.trim()),
      })
      const stripe = storeStripe.client(req.payload)
      // Whose revenue an order is: the location that
      // hands it over when it is collected, the main location, which ships,
      // when it is shipped. Said on the payment, with how it is received,
      // where the back office splits one treasury by location.
      const revenueLocation = await resolveRevenueLocation(
        req.payload,
        fulfillment.method === 'pickup' ? location : null,
        req,
      )

      // A session already paid keeps its transaction for its order; one
      // left open is closed before its transaction is reused. One Stripe
      // cannot answer for may be paid, so nothing is changed.
      const pending = await pendingTransactionOf(
        req,
        transactionsSlug,
        cartId,
        'stripe',
      )
      const previous = pending?.stripe?.checkoutSessionID
        ? await stripe.checkout.sessions
            .retrieve(pending.stripe.checkoutSessionID)
            .catch(() => {
              throw refuse(
                502,
                'store.refusals.paymentPageFailed',
                'Stripe did not return a payment page.',
              )
            })
        : null
      const record = {
        ...common,
        paymentMethod: 'stripe' as const,
        shippingAddress: address ? shippingAddressOf(address) : undefined,
        stripe: {
          checkoutSessionID: null,
          customerID: stripeCustomerId,
          paymentIntentID: null,
        },
      }
      // The page left open is closed before its transaction is reused: one
      // paid in between cannot be closed, and keeps its transaction.
      const closed =
        previous?.status === 'open'
          ? await stripe.checkout.sessions.expire(previous.id).then(
              () => true,
              () => false,
            )
          : previous?.status !== 'complete'
      const transaction = (
        pending && closed
          ? await req.payload.update({
              collection: transactionsSlug as 'transactions',
              data: record,
              depth: 0,
              id: pending.id,
              req,
              overrideAccess: true,
            })
          : await req.payload.create({
              collection: transactionsSlug as 'transactions',
              data: record,
              depth: 0,
              req,
              overrideAccess: true,
            })
      ) as Transaction

      const metadata = {
        cartID: cartId,
        customer: user?.publicId ?? '',
        fulfillment: fulfillment.method,
        paymentType: 'store',
        transactionID: String(transaction.id),
        ...(revenueLocation ? { location: revenueLocation } : {}),
        // The app's mark, so another app sharing the Stripe account leaves
        // the session alone.
        ...stripeSiteMark(req.payload).metadata,
      }
      const session = await stripe.checkout.sessions.create({
        cancel_url: checkoutUrl,
        ...(user && stripeCustomerId
          ? {
              ...(user.publicId ? { client_reference_id: user.publicId } : {}),
              customer: stripeCustomerId,
              saved_payment_method_options: {
                payment_method_save: 'enabled' as const,
              },
            }
          : { customer_email: buyer.customerEmail ?? undefined }),
        line_items: [
          {
            price_data: {
              currency: currencyCode.toLowerCase(),
              product_data: { name: await stripeLineOf(req.payload, locale) },
              unit_amount: total,
            },
            quantity: 1,
          },
        ],
        metadata,
        mode: 'payment',
        // A hold, not a charge: captured when the order ships or is
        // collected, or by the job on the sixth day.
        payment_intent_data: { capture_method: 'manual', metadata },
        success_url: `${checkoutUrl}?session_id={CHECKOUT_SESSION_ID}`,
      })
      if (!session.url) {
        throw refuse(
          502,
          'store.refusals.paymentPageFailed',
          'Stripe did not return a payment page.',
        )
      }
      await req.payload.update({
        collection: transactionsSlug as 'transactions',
        data: {
          stripe: {
            checkoutSessionID: session.id,
            customerID: stripeCustomerId,
            paymentIntentID: null,
          },
        },
        depth: 0,
        id: transaction.id,
        req,
        overrideAccess: true,
      })
      return {
        message: 'Payment initiated',
        sessionID: session.id,
        url: session.url,
      }
    })
  }
