import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import {
  deliverQueuedMail,
  getMessagingOptions,
} from '@pravahaone/payload-messaging/server'
import { getPaymentOptions } from '@pravahaone/payload-payment'
import { formatAmount } from '@pravahaone/payload-payment/lib'
import { getFormattingLocale, getSiteCountry } from '@pravahaone/shared'

import config from '../../dev/payload.config'
import { sendOrderShippedEmail } from '../../src/email/order-shipped'
import { createQuoteEndpoint } from '../../src/endpoints/quote'
import { getStoreOptions } from '../../src/options'
import { isPaymentMismatch, recordOrder } from '../../src/payments/confirm'
import { sendOrderUpdate } from '../../src/payments/hold'
import { validateCheckoutRequest } from '../../src/payments/initiate'
import { buildMailItems, formatOrderNumber } from '../../src/payments/lines'
import { resolveFulfillment } from '../../src/server/fulfillment'
import {
  getCouponRefusal,
  quoteCart,
  resolveCoupon,
} from '../../src/server/quote'
import type { Coupon, Order, Transaction } from '../../src/types'

/**
 * Pricing a cart against a real database: the shipping rates, the tax
 * and the volume discount from the plugin's options (the dev config's),
 * the fulfillment resolved to a destination, the coupon entered or
 * owned, the lines, the order a paid transaction becomes, and the mails.
 */

let payload: Payload
const stamp = Date.now().toString(36)
const sinkDir = mkdtempSync(join(tmpdir(), 'store-mail-'))

type User = { email: string; id: string; preferredLocale?: string }

const createUser = async (roles: string[]): Promise<User> =>
  (await payload.create({
    collection: 'users',
    data: {
      email: `${roles[0] ?? 'member'}-${stamp}-${crypto.randomUUID()}@example.test`,
      name: 'Ada Customer',
      password: 'int-test-password-1',
      grants: roles.includes('admin')
        ? [{ note: 'test', role: 'superuser' }]
        : [],
    } as never,
    overrideAccess: true,
  })) as User

let product: { id: string }
let heavy: { id: string }

beforeAll(async () => {
  payload = await getPayload({ config })
  // The suite reads the mail the flows send: the sink is named on the
  // options the plugin holds on the config.
  getMessagingOptions(payload).mail.sink = sinkDir
  // A paid order asks Stripe what was refunded of it already: nothing.
  getPaymentOptions(payload).processors[0]!.client = () =>
    ({
      paymentIntents: { retrieve: async () => ({ latest_charge: null }) },
    }) as never
  product = await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      priceInUSD: 2000,
      priceInUSDEnabled: true,
      slug: `book-${stamp}`,
      title: `Book ${stamp}`,
      weight: 300,
    } as never,
    overrideAccess: true,
  })
  heavy = await payload.create({
    collection: 'products',
    data: {
      _status: 'published',
      priceInUSD: 500,
      priceInUSDEnabled: true,
      slug: `atlas-${stamp}`,
      title: `Atlas ${stamp}`,
      weight: 1500,
    } as never,
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const cartFor = async (
  customer: User,
  items: { product: string; quantity: number }[],
) =>
  payload.create({
    collection: 'carts',
    data: { customer: customer.id, items } as never,
    overrideAccess: true,
  })

describe('a quoted cart', () => {
  it('prices the lines from the settings: discount, shipping by weight, total', async () => {
    const customer = await createUser(['member'])
    const cart = await cartFor(customer, [{ product: product.id, quantity: 3 }])

    const shipped = await quoteCart({
      cartId: String(cart.id),
      currencyCode: 'USD',
      customerId: customer.id,
      fulfillment: { method: 'ship', country: 'US' },
      payload,
    })
    expect(shipped.quote.subtotal).toBe(6000)
    expect(shipped.quote.weight).toBe(900)
    expect(shipped.quote.discounts).toEqual([
      { kind: 'volume', label: '10% off', amount: 600, percent: 10 },
    ])
    expect(shipped.quote.shipping).toMatchObject({
      label: 'Domestic',
      amount: 900,
    })
    expect(shipped.quote.total).toBe(6300)

    const collected = await quoteCart({
      cartId: String(cart.id),
      currencyCode: 'USD',
      customerId: customer.id,
      fulfillment: { method: 'pickup' },
      payload,
    })
    expect(collected.quote.shipping).toMatchObject({ amount: 0 })
    expect(collected.quote.total).toBe(5400)
  })

  it('takes the tax out of prices that include it, at the rate of each product’s tax class', async () => {
    const options = getStoreOptions(payload)
    const before = {
      pricesIncludeTax: options.pricesIncludeTax,
      taxRates: options.taxRates,
    }
    Object.assign(options, {
      pricesIncludeTax: true,
      taxRates: [
        { country: 'US', region: 'IL', percent: 20 },
        { country: 'US', percent: 5, taxClass: 'reduced' },
      ],
    })
    try {
      const reduced = await payload.create({
        collection: 'products',
        data: {
          _status: 'published',
          priceInUSD: 2100,
          priceInUSDEnabled: true,
          taxClass: 'reduced',
          title: `Primer ${stamp}`,
          weight: 100,
        } as never,
        overrideAccess: true,
      })
      const customer = await createUser(['member'])
      const cart = await cartFor(customer, [
        { product: product.id, quantity: 1 },
        { product: reduced.id, quantity: 1 },
      ])
      const { quote } = await quoteCart({
        cartId: String(cart.id),
        currencyCode: 'USD',
        customerId: customer.id,
        fulfillment: { country: 'US', method: 'pickup', region: 'IL' },
        payload,
      })
      // 2000 holds 20% (333.33); 2100 holds 5% (100), from the country's
      // reduced rate since the region names none.
      expect(quote.tax).toEqual({ amount: 433, included: true, rate: null })
      expect(quote.total).toBe(4100)
    } finally {
      Object.assign(options, before)
    }
  })

  it('takes the tax rates, the tiers and whether prices hold the tax from the plugin’s options', async () => {
    const options = getStoreOptions(payload)
    const before = {
      pricesIncludeTax: options.pricesIncludeTax,
      taxRates: options.taxRates,
      volumeTiers: options.volumeTiers,
    }
    Object.assign(options, {
      pricesIncludeTax: false,
      taxRates: [{ country: 'US', region: 'IL', percent: 7 }],
      volumeTiers: [{ threshold: 1000, percent: 20 }],
    })
    try {
      const customer = await createUser(['member'])
      const cart = await cartFor(customer, [
        { product: product.id, quantity: 1 },
      ])
      const { quote } = await quoteCart({
        cartId: String(cart.id),
        currencyCode: 'USD',
        customerId: customer.id,
        fulfillment: { country: 'US', method: 'ship', region: 'IL' },
        payload,
      })
      // 2000 less 20% is 1600, taxed at 7% (112), shipped for 400.
      expect(quote.discounts).toEqual([
        { kind: 'volume', label: '20% off', amount: 400, percent: 20 },
      ])
      expect(quote.tax).toEqual({ amount: 112, included: false, rate: 7 })
      expect(quote.total).toBe(2112)
    } finally {
      Object.assign(options, before)
    }
  })

  it('ships at the options’ rates, the label in the customer’s language or the default one', async () => {
    const options = getStoreOptions(payload)
    const before = options.shippingRates
    Object.assign(options, {
      shippingRates: [
        {
          label: { en: 'Courier', es: 'Mensajero' },
          countries: ['US'],
          freeAbove: 3000,
          bands: [{ upTo: 2000, amount: 700 }],
        },
        { label: { en: 'Abroad' }, bands: [{ upTo: 2000, amount: 1500 }] },
      ],
    })
    try {
      const customer = await createUser(['member'])
      const one = await cartFor(customer, [
        { product: product.id, quantity: 1 },
      ])
      const quoted = (
        cart: { id: unknown },
        country: string,
        locale?: string,
      ) =>
        quoteCart({
          cartId: String(cart.id),
          currencyCode: 'USD',
          customerId: customer.id,
          fulfillment: { country, method: 'ship' },
          locale,
          payload,
        })
      expect((await quoted(one, 'US', 'es')).quote.shipping).toEqual({
        amount: 700,
        available: true,
        label: 'Mensajero',
      })
      expect((await quoted(one, 'US')).quote.shipping).toMatchObject({
        label: 'Courier',
      })
      // No Spanish label: the default locale's.
      expect((await quoted(one, 'FR', 'es')).quote.shipping).toEqual({
        amount: 1500,
        available: true,
        label: 'Abroad',
      })
      // 4000 reaches the free-above line of 3000.
      const two = await cartFor(customer, [
        { product: product.id, quantity: 2 },
      ])
      expect((await quoted(two, 'US', 'en')).quote.shipping).toMatchObject({
        amount: 0,
        label: 'Courier',
      })
    } finally {
      Object.assign(options, { shippingRates: before })
    }
  })

  it('ships nowhere when the options name no shipping rate', async () => {
    const options = getStoreOptions(payload)
    const before = options.shippingRates
    Object.assign(options, { shippingRates: [] })
    try {
      const customer = await createUser(['member'])
      const cart = await cartFor(customer, [
        { product: product.id, quantity: 1 },
      ])
      const { quote } = await quoteCart({
        cartId: String(cart.id),
        currencyCode: 'USD',
        customerId: customer.id,
        fulfillment: { country: 'US', method: 'ship' },
        payload,
      })
      expect(quote.shipping).toEqual({ available: false, reason: 'no-rate' })
      expect(quote.total).toBeUndefined()
    } finally {
      Object.assign(options, { shippingRates: before })
    }
  })

  it('refuses to ship a cart heavier than the destination rate carries', async () => {
    const customer = await createUser(['member'])
    const cart = await cartFor(customer, [{ product: heavy.id, quantity: 1 }])
    const abroad = await quoteCart({
      cartId: String(cart.id),
      currencyCode: 'USD',
      customerId: customer.id,
      fulfillment: { method: 'ship', country: 'FR' },
      payload,
    })
    expect(abroad.quote.shipping).toEqual({
      available: false,
      reason: 'too-heavy',
    })
    expect(abroad.quote.total).toBeUndefined()
  })
})

describe('a product the site does not sell now', () => {
  it('has no price in a cart: one never published, and one taken off the site', async () => {
    const customer = await createUser(['member'])
    const priced = async (id: string) =>
      (
        await quoteCart({
          cartId: String(
            (await cartFor(customer, [{ product: id, quantity: 1 }])).id,
          ),
          currencyCode: 'USD',
          customerId: customer.id,
          fulfillment: { method: 'pickup' },
          payload,
        })
      ).quote.total
    const draft = await payload.create({
      collection: 'products',
      data: {
        _status: 'draft',
        priceInUSD: 100,
        priceInUSDEnabled: true,
        slug: `draft-${stamp}`,
        weight: 100,
        title: `Draft ${stamp}`,
      } as never,
      draft: true,
      overrideAccess: true,
    })
    expect(await priced(String(draft.id))).toBeUndefined()

    const withdrawn = await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        priceInUSD: 100,
        priceInUSDEnabled: true,
        slug: `withdrawn-${stamp}`,
        weight: 100,
        title: `Withdrawn ${stamp}`,
      } as never,
      overrideAccess: true,
    })
    expect(await priced(String(withdrawn.id))).toBe(100)
    await payload.update({
      collection: 'products',
      data: { _status: 'draft' } as never,
      id: withdrawn.id,
      overrideAccess: true,
    })
    expect(await priced(String(withdrawn.id))).toBeUndefined()
  })
})

describe('a line sold by variant', () => {
  it('has no price with a variant of another product, or with no variant', async () => {
    const customer = await createUser(['member'])
    const size = await payload.create({
      collection: 'variantTypes',
      data: { label: 'Size', name: `size-${stamp}` } as never,
      overrideAccess: true,
    })
    const small = await payload.create({
      collection: 'variantOptions',
      data: { label: 'Small', value: 'small', variantType: size.id } as never,
      overrideAccess: true,
    })
    const shirt = await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        enableVariants: true,
        slug: `shirt-${stamp}`,
        weight: 100,
        title: `Shirt ${stamp}`,
        variantTypes: [size.id],
      } as never,
      overrideAccess: true,
    })
    const smallShirt = await payload.create({
      collection: 'variants',
      data: {
        _status: 'published',
        options: [small.id],
        priceInUSD: 10,
        priceInUSDEnabled: true,
        product: shirt.id,
      } as never,
      overrideAccess: true,
    })
    const priced = async (item: Record<string, unknown>) =>
      (
        await quoteCart({
          cartId: String(
            (
              await payload.create({
                collection: 'carts',
                data: {
                  customer: customer.id,
                  items: [{ quantity: 1, ...item }],
                } as never,
                overrideAccess: true,
              })
            ).id,
          ),
          currencyCode: 'USD',
          customerId: customer.id,
          fulfillment: { method: 'pickup' },
          payload,
        })
      ).quote.total
    expect(await priced({ product: shirt.id, variant: smallShirt.id })).toBe(10)
    // The book's line, charged at the shirt's price.
    expect(
      await priced({ product: product.id, variant: smallShirt.id }),
    ).toBeUndefined()
    expect(await priced({ product: shirt.id })).toBeUndefined()
  })
})

describe("a cart line's quantity", () => {
  it('is a whole number of at least one', async () => {
    const customer = await createUser(['member'])
    await expect(
      cartFor(customer, [{ product: product.id, quantity: 1.5 }]),
    ).rejects.toThrow()
    await expect(
      cartFor(customer, [{ product: product.id, quantity: 0 }]),
    ).rejects.toThrow()
    await expect(
      cartFor(customer, [{ product: product.id, quantity: 2 }]),
    ).resolves.toBeDefined()
  })
})

describe('the quote endpoint', () => {
  const call = async (user: null | User, body: unknown) => {
    const req = await createPayloadRequest({
      user: (user ?? undefined) as never,
      payload,
    })
    req.data = body as never
    try {
      const response = (await createQuoteEndpoint('USD').handler(
        req,
      )) as Response
      return { body: await response.json(), status: response.status }
    } catch (error) {
      return {
        body: null,
        status: (error as { status?: number }).status ?? 500,
      }
    }
  }

  it("prices the signed-in customer's cart, and a guest's by its secret", async () => {
    expect(
      (await call(null, { fulfillment: { method: 'pickup' } })).status,
    ).toBe(404)
    const guest = (await payload.create({
      collection: 'carts',
      data: { items: [{ product: product.id, quantity: 1 }] } as never,
      overrideAccess: true,
    })) as { id: string; secret: string }
    const shipTo = {
      country: 'us',
      locality: 'Springfield',
      postalCode: '62701',
      recipient: 'Gus Guest',
      region: 'IL',
      streetAddress: '1 State St',
    }
    expect(
      (
        await call(null, {
          cartID: guest.id,
          fulfillment: { address: shipTo, method: 'ship' },
          secret: 'not-it',
        })
      ).status,
    ).toBe(404)
    const guestQuote = await call(null, {
      cartID: guest.id,
      fulfillment: { address: shipTo, method: 'ship' },
      secret: guest.secret,
    })
    expect(guestQuote.status).toBe(200)
    expect(guestQuote.body.quote.total).toBeGreaterThan(2000)
    // A guest names a street to ship to, not a saved address.
    expect(
      (
        await call(null, {
          cartID: guest.id,
          fulfillment: {
            address: { locality: 'Springfield' },
            method: 'ship',
          },
          secret: guest.secret,
        })
      ).status,
    ).toBe(400)

    const customer = await createUser(['member'])
    expect(
      (await call(customer, { fulfillment: { method: 'pickup' } })).status,
    ).toBe(404)
    await cartFor(customer, [{ product: product.id, quantity: 1 }])
    expect(
      (await call(customer, { fulfillment: { method: 'ship' } })).status,
    ).toBe(400)
    // Two open carts, as an account merge leaves: the one the page shows
    // is priced, not the one changed last.
    const shown = await cartFor(customer, [
      { product: product.id, quantity: 2 },
    ])
    await cartFor(customer, [{ product: product.id, quantity: 1 }])
    const named = await call(customer, {
      cartID: shown.id,
      fulfillment: { method: 'pickup' },
    })
    expect(named.status).toBe(200)
    expect(named.body.quote.subtotal).toBe(4000)
    expect(
      (
        await call(await createUser(['member']), {
          cartID: shown.id,
          fulfillment: { method: 'pickup' },
        })
      ).status,
    ).toBe(404)
    const quoted = await call(customer, {
      coupon: 'nope',
      fulfillment: { method: 'ship', country: 'us' },
    })
    expect(quoted.status).toBe(200)
    expect(quoted.body.quote.total).toBe(2400)
    expect(quoted.body.coupon).toBeNull()
    expect(quoted.body.couponRefusal).toBe('unknown')
  })
})

describe('a coupon', () => {
  it('is applied when entered, refused with a reason, and applies itself to its owner', async () => {
    const owner = await createUser(['member'])
    const other = await createUser(['member'])
    const open = (await payload.create({
      collection: 'coupons',
      data: { code: ` welcome-${stamp} `, kind: 'percent', value: 25 } as never,
      overrideAccess: true,
    })) as Coupon
    expect(open.code).toBe(`WELCOME-${stamp.toUpperCase()}`)
    const standing = (await payload.create({
      collection: 'coupons',
      data: {
        code: `mine-${stamp}`,
        customer: owner.id,
        kind: 'fixed',
        value: 300,
      } as never,
      overrideAccess: true,
    })) as Coupon
    const spent = (await payload.create({
      collection: 'coupons',
      data: {
        code: `spent-${stamp}`,
        kind: 'fixed',
        maxRedemptions: 1,
        redemptions: 1,
        value: 100,
      } as never,
      overrideAccess: true,
    })) as Coupon

    expect(getCouponRefusal(spent, other.id)).toBe('used-up')
    expect(getCouponRefusal(standing, other.id)).toBe('someone-elses')
    expect(getCouponRefusal(standing, owner.id)).toBeUndefined()
    expect(getCouponRefusal({ ...open, active: false }, other.id)).toBe(
      'inactive',
    )
    expect(
      getCouponRefusal(
        {
          ...open,
          // A day picked in the panel, which has passed.
          validUntil: new Date(Date.now() - 2 * 86_400_000).toISOString(),
        },
        other.id,
      ),
    ).toBe('expired')

    const entered = await resolveCoupon({
      code: open.code.toLowerCase(),
      customerId: other.id,
      payload,
    })
    expect(entered.coupon?.id).toBe(open.id)
    const unknown = await resolveCoupon({
      code: 'NOPE',
      customerId: other.id,
      payload,
    })
    expect(unknown.refusal).toBe('unknown')
    const own = await resolveCoupon({ customerId: owner.id, payload })
    expect(own.coupon?.id).toBe(standing.id)
    const none = await resolveCoupon({ customerId: other.id, payload })
    expect(none.coupon).toBeUndefined()

    const cart = await cartFor(owner, [{ product: product.id, quantity: 1 }])
    const quoted = await quoteCart({
      cartId: String(cart.id),
      currencyCode: 'USD',
      customerId: owner.id,
      fulfillment: { method: 'pickup' },
      payload,
    })
    expect(quoted.quote.discounts).toEqual([
      { kind: 'coupon', label: standing.code, amount: 300 },
    ])
    expect(quoted.quote.total).toBe(1700)
  })

  it('applies its owner’s standing coupon behind 10 newer ones used up', async () => {
    const owner = await createUser(['member'])
    const standing = (await payload.create({
      collection: 'coupons',
      data: {
        code: `older-${stamp}`,
        customer: owner.id,
        kind: 'fixed',
        value: 200,
      } as never,
      overrideAccess: true,
    })) as Coupon
    for (let index = 0; index < 10; index += 1) {
      await payload.create({
        collection: 'coupons',
        data: {
          code: `used-${index}-${stamp}`,
          customer: owner.id,
          kind: 'fixed',
          maxRedemptions: 1,
          redemptions: 1,
          value: 100,
        } as never,
        overrideAccess: true,
      })
    }
    const own = await resolveCoupon({ customerId: owner.id, payload })
    expect(own.coupon?.id).toBe(standing.id)
  })
})

describe('an order', () => {
  it('needs a phone to ship, stamps when fulfilled, and mails the customer when shipped', async () => {
    const customer = await createUser(['member'])
    const base = {
      amount: 2000,
      currency: 'USD',
      customer: customer.id,
      items: [{ product: product.id, quantity: 2 }],
      lines: { subtotal: 4000, total: 4900 },
      status: 'processing',
    }
    await expect(
      payload.create({
        collection: 'orders',
        data: { ...base, fulfillmentMethod: 'ship' } as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/contact phone/)

    const order = (await payload.create({
      collection: 'orders',
      data: {
        ...base,
        contactPhone: '+13125550100',
        fulfillmentMethod: 'ship',
      } as never,
      overrideAccess: true,
    })) as Order
    expect(order.fulfillment?.status).toBe('pending')
    expect(order.fulfillment?.fulfilledAt).toBeFalsy()

    await deliverQueuedMail(payload)
    const before = readdirSync(sinkDir).length
    const shipped = (await payload.update({
      collection: 'orders',
      id: order.id,
      data: {
        fulfillment: { status: 'shipped', trackingReference: 'RR123456789US' },
      } as never,
      overrideAccess: true,
    })) as Order
    expect(shipped.fulfillment?.fulfilledAt).toBeTruthy()

    // Queued with the write, and sent by the run after the response.
    expect(readdirSync(sinkDir).length).toBe(before)
    await deliverQueuedMail(payload)
    const files = readdirSync(sinkDir)
    expect(files.length).toBe(before + 1)
    const mail = JSON.parse(readFileSync(join(sinkDir, files.at(-1)!), 'utf8'))
    expect(mail.to).toBe(customer.email)
    expect(mail.subject).toMatch(/on its way/)
    expect(mail.text).toContain(`Book ${stamp} × 2`)
    expect(mail.text).toContain('RR123456789US')
    expect(mail.text).toContain('$49.00')

    // Saving again without a change of status mails nothing.
    await payload.update({
      collection: 'orders',
      id: order.id,
      data: {
        fulfillment: { status: 'shipped', trackingReference: 'RR1' },
      } as never,
      overrideAccess: true,
    })
    await deliverQueuedMail(payload)
    expect(readdirSync(sinkDir).length).toBe(before + 1)
    // The account's address is taken onto the order it is linked to.
    expect(order.customerEmail).toBe(customer.email)
  })

  it('carries its buyer, and mails the address on it where no account is linked', async () => {
    await expect(
      payload.create({
        collection: 'orders',
        data: {
          amount: 2000,
          currency: 'USD',
          fulfillmentMethod: 'pickup',
          items: [{ product: product.id, quantity: 1 }],
          status: 'processing',
        } as never,
        overrideAccess: true,
      }),
    ).rejects.toThrow(/Customer email/)

    const order = (await payload.create({
      collection: 'orders',
      data: {
        amount: 2000,
        contactPhone: '+13125550100',
        currency: 'USD',
        customerEmail: `buyer-${stamp}@pravaha-int.org`,
        customerName: 'Bea Buyer',
        fulfillmentMethod: 'ship',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2000, total: 2400 },
        preferredLocale: 'es',
        status: 'processing',
      } as never,
      overrideAccess: true,
    })) as Order
    await deliverQueuedMail(payload)
    const before = readdirSync(sinkDir).length
    await payload.update({
      collection: 'orders',
      id: order.id,
      data: { fulfillment: { status: 'shipped' } } as never,
      overrideAccess: true,
    })
    await deliverQueuedMail(payload)
    const files = readdirSync(sinkDir)
    expect(files.length).toBe(before + 1)
    const mail = JSON.parse(readFileSync(join(sinkDir, files.at(-1)!), 'utf8'))
    expect(mail.to).toBe(`buyer-${stamp}@pravaha-int.org`)
    expect(mail.text).toContain('Bea Buyer')
  })
})

describe('the fulfillment', () => {
  it("resolves an address on the customer's profile or a pickup location to a destination the tax table matches", async () => {
    const customer = await createUser(['member'])
    const other = await createUser(['member'])
    // The one address book is the profile's: a labeled row on the account.
    const profile = (await payload.update({
      collection: 'users',
      data: {
        addresses: [
          {
            locality: 'Springfield',
            country: 'US',
            label: 'Home',
            postalCode: '60601',
            region: 'IL',
            streetAddress: '1 State St',
          },
        ],
        familyName: 'Customer',
        givenName: 'Ada',
      } as never,
      id: customer.id,
      overrideAccess: true,
    })) as unknown as { addresses: { id: string }[] }
    const address = profile.addresses[0]!
    const location = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        address: {
          locality: 'New York',
          country: 'US',
          postalCode: '10001',
          region: 'NY',
          streetAddress: '1 Pickup Lane',
        },
        name: `Pickup ${stamp}`,
        offersPickup: true,
      } as never,
      overrideAccess: true,
    })
    const closed = await payload.create({
      collection: 'locations',
      data: {
        active: true,
        name: `Closed ${stamp}`,
        offersPickup: false,
      } as never,
      overrideAccess: true,
    })

    const shipped = await resolveFulfillment({
      customerId: customer.id,
      payload,
      request: { method: 'ship', addressId: String(address.id) },
    })
    expect(shipped.fulfillment).toEqual({
      method: 'ship',
      country: 'US',
      region: 'IL',
    })
    expect(shipped.address).toMatchObject({
      locality: 'Springfield',
      postalCode: '60601',
      recipient: 'Ada Customer',
      streetAddress: '1 State St',
    })
    await expect(
      resolveFulfillment({
        customerId: other.id,
        payload,
        request: { method: 'ship', addressId: String(address.id) },
      }),
    ).rejects.toThrow(/saved addresses/)

    const collected = await resolveFulfillment({
      customerId: customer.id,
      payload,
      request: { method: 'pickup', pickupLocationId: String(location.id) },
    })
    expect(collected.fulfillment).toEqual({
      method: 'pickup',
      country: 'US',
      region: 'NY',
    })
    await expect(
      resolveFulfillment({
        customerId: customer.id,
        payload,
        request: { method: 'pickup', pickupLocationId: String(closed.id) },
      }),
    ).rejects.toThrow(/pickup/)

    // The endpoint prices to the address: Illinois is taxed, shipping applies.
    await cartFor(customer, [{ product: product.id, quantity: 1 }])
    const req = await createPayloadRequest({ user: customer as never, payload })
    req.data = {
      fulfillment: { method: 'ship', addressId: String(address.id) },
    }
    const response = (await createQuoteEndpoint('USD').handler(req)) as Response
    const body = await response.json()
    expect(body.quote.tax).toEqual({ amount: 200, included: false, rate: 10 })
    expect(body.quote.total).toBe(2000 + 200 + 400)
  })
})

describe('a state or province', () => {
  const given = (region: string) =>
    resolveFulfillment({
      customerId: null,
      payload,
      request: {
        address: {
          country: 'US',
          locality: 'Springfield',
          postalCode: '62701',
          recipient: 'Gus Guest',
          region,
          streetAddress: '1 State St',
        },
        method: 'ship',
      } as never,
    })

  it('given by its name is taxed by its code, and one the country does not have is refused', async () => {
    const named = await given('Illinois')
    expect(named.fulfillment).toEqual({
      method: 'ship',
      country: 'US',
      region: 'IL',
    })
    expect(named.address?.region).toBe('IL')
    await expect(given('Ilinois')).rejects.toThrow(/shippingAddress\.region/)
  })

  it('is refused when missing where the country asks for one, so no order dodges its tax', async () => {
    await expect(given('')).rejects.toThrow(/shippingAddress\.region/)
  })
})

describe("an order's address", () => {
  /** A member whose profile holds `row`, and the row as saved. */
  const createMemberWithAddress = async (row: Record<string, string>) => {
    const customer = await createUser(['member'])
    const saved = (await payload.update({
      collection: 'users',
      data: {
        addresses: [{ label: 'Home', ...row }],
        familyName: 'Customer',
        givenName: 'Ada',
      } as never,
      id: customer.id,
      overrideAccess: true,
    })) as unknown as { addresses: ({ id: string } & Record<string, string>)[] }
    return { customer, row: saved.addresses[0]! }
  }

  /** A paid transaction that ships to `address`, made an order. */
  const recordOrderTo = async (customer: User, address: unknown) => {
    const cart = await cartFor(customer, [{ product: product.id, quantity: 1 }])
    const transaction = (await payload.create({
      collection: 'transactions',
      data: {
        amount: 2400,
        billingAddress: address,
        cart: cart.id,
        contactPhone: '+13125550100',
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'ship',
        items: [{ product: product.id, quantity: 1 }],
        lines: { subtotal: 2000, total: 2400 },
        paymentMethod: 'stripe',
        status: 'pending',
        stripe: { customerID: 'cus_test', paymentIntentID: `pi_a_${stamp}` },
      } as never,
      overrideAccess: true,
    })) as Transaction
    return recordOrder({
      paymentIntent: {
        amount: 2400,
        currency: 'usd',
        id: `pi_a_${stamp}_${transaction.id}`,
      },
      req: await createPayloadRequest({ payload }),
      transaction,
    })
  }

  it('keeps a district as its own part, from a saved address and a given one', async () => {
    const { customer, row } = await createMemberWithAddress({
      country: 'MX',
      dependentLocality: 'Centro',
      extendedAddress: 'Depto 4',
      locality: 'Ciudad de México',
      postalCode: '06000',
      region: 'CMX',
      streetAddress: 'Calle 5 de Mayo 1',
    })
    const shipped = await resolveFulfillment({
      customerId: customer.id,
      payload,
      request: { method: 'ship', addressId: String(row.id) },
    })
    expect(shipped.address).toMatchObject({
      dependentLocality: 'Centro',
      extendedAddress: 'Depto 4',
    })
    const order = await recordOrderTo(customer, shipped.address)
    expect(order.shippingAddress).toMatchObject({
      dependentLocality: 'Centro',
      extendedAddress: 'Depto 4',
    })

    const given = await resolveFulfillment({
      customerId: null,
      payload,
      request: {
        address: {
          country: 'MX',
          dependentLocality: 'Centro',
          locality: 'Ciudad de México',
          postalCode: '06000',
          recipient: 'Gus Guest',
          region: 'CMX',
          streetAddress: 'Calle 5 de Mayo 1',
        },
        method: 'ship',
      } as never,
    })
    expect(given.address).toMatchObject({
      dependentLocality: 'Centro',
      extendedAddress: null,
    })
  })

  it('is refused at checkout where its country refuses it, with the message a saved address gets', async () => {
    const getFieldErrors = (promise: Promise<unknown>) =>
      promise.then(
        () => null,
        (error: { data?: { errors?: { message: string; path: string }[] } }) =>
          error.data?.errors ?? [],
      )
    const address = {
      country: 'US',
      locality: 'Springfield',
      postalCode: '1234',
      recipient: 'Gus Guest',
      region: 'IL',
      streetAddress: '1 State St',
    }
    const refused = await getFieldErrors(
      resolveFulfillment({
        customerId: null,
        payload,
        request: { address, method: 'ship' } as never,
      }),
    )
    expect(refused).toEqual([
      { message: 'Invalid postal code', path: 'shippingAddress.postalCode' },
    ])
    // The checkout's own admission, before any payment is opened.
    expect(
      await getFieldErrors(
        validateCheckoutRequest({
          body: {
            contactPhone: '+13125550100',
            customerEmail: `bad-zip-${stamp}@example.test`,
            fulfillment: { address, method: 'ship' },
          },
          req: await createPayloadRequest({ payload }),
        }),
      ),
    ).toEqual(refused)
    // The same address saved to a profile is refused with the same words.
    const customer = await createUser(['member'])
    const { recipient: _recipient, ...row } = address
    const saved = await getFieldErrors(
      payload.update({
        collection: 'users',
        data: { addresses: [row] } as never,
        id: customer.id,
        overrideAccess: true,
      }),
    )
    expect(saved?.map(({ message }) => message)).toEqual([refused![0]!.message])
    // A part the country requires, left out.
    const { region: _region, ...noRegion } = { ...address, postalCode: '62701' }
    expect(
      await getFieldErrors(
        resolveFulfillment({
          customerId: null,
          payload,
          request: { address: noRegion, method: 'ship' } as never,
        }),
      ),
    ).toEqual([{ message: expect.any(String), path: 'shippingAddress.region' }])
  })

  it('made from a saved address carries every part of it', async () => {
    const { customer, row } = await createMemberWithAddress({
      country: 'US',
      extendedAddress: 'Apt 4',
      locality: 'Springfield',
      postalCode: '62701',
      region: 'IL',
      streetAddress: '1 State St',
    })
    const parts = {
      country: 'US',
      dependentLocality: null,
      extendedAddress: 'Apt 4',
      locality: 'Springfield',
      organization: null,
      postalCode: '62701',
      recipient: 'Ada Customer',
      region: 'IL',
      streetAddress: '1 State St',
    }
    const shipped = await resolveFulfillment({
      customerId: customer.id,
      payload,
      request: { method: 'ship', addressId: String(row.id) },
    })
    expect(shipped.address).toEqual(parts)
    const order = await recordOrderTo(customer, shipped.address)
    expect(order.shippingAddress).toMatchObject(parts)

    // An account with no name still ships to its saved address; a given
    // address names who receives it.
    const nameless = (await payload.create({
      collection: 'users',
      data: {
        addresses: [{ label: 'Home', ...row, id: undefined }],
        email: `nameless-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })) as unknown as { addresses: { id: string }[]; id: string }
    expect(
      (
        await resolveFulfillment({
          customerId: String(nameless.id),
          payload,
          request: {
            method: 'ship',
            addressId: String(nameless.addresses[0]!.id),
          },
        })
      ).address?.recipient,
    ).toBe('')
    const { recipient: _recipient, ...unnamed } = parts
    await expect(
      resolveFulfillment({
        customerId: null,
        payload,
        request: { address: unnamed, method: 'ship' } as never,
      }),
    ).rejects.toThrow(/shippingAddress\.recipient/)
  })
})

describe('an order of a variant', () => {
  it('names the variant in the mail, not the product alone', async () => {
    const customer = await createUser(['member'])
    const color = await payload.create({
      collection: 'variantTypes',
      data: { label: 'Color', name: `color-${stamp}` } as never,
      overrideAccess: true,
    })
    const green = await payload.create({
      collection: 'variantOptions',
      data: { label: 'Green', value: 'green', variantType: color.id } as never,
      overrideAccess: true,
    })
    const mug = await payload.create({
      collection: 'products',
      data: {
        _status: 'published',
        enableVariants: true,
        slug: `mug-${stamp}`,
        weight: 100,
        title: `Mug ${stamp}`,
        variantTypes: [color.id],
      } as never,
      overrideAccess: true,
    })
    const greenMug = await payload.create({
      collection: 'variants',
      data: {
        _status: 'published',
        options: [green.id],
        priceInUSD: 900,
        priceInUSDEnabled: true,
        product: mug.id,
      } as never,
      overrideAccess: true,
    })
    const cart = await cartFor(customer, [{ product: mug.id, quantity: 1 }])
    const transaction = (await payload.create({
      collection: 'transactions',
      data: {
        amount: 900,
        cart: cart.id,
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'pickup',
        items: [{ product: mug.id, quantity: 1, variant: greenMug.id }],
        lines: { subtotal: 900, total: 900 },
        paymentMethod: 'stripe',
        status: 'pending',
      } as never,
      overrideAccess: true,
    })) as Transaction
    await deliverQueuedMail(payload)
    const before = readdirSync(sinkDir).length
    await recordOrder({
      payment: { status: 'authorized' },
      paymentIntent: { amount: 900, currency: 'usd', id: `pi_mug_${stamp}` },
      req: await createPayloadRequest({ payload }),
      transaction,
    })
    // The confirmation is queued with the order, and sent by the queue's run.
    await deliverQueuedMail(payload)
    const confirmation = readdirSync(sinkDir)
      .sort()
      .slice(before)
      .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
      .find((mail) => mail.to === customer.email)
    expect(confirmation?.text).toContain(`Mug ${stamp} — Green`)
  })
})

describe("a checkout's admission", () => {
  it('is read once for a request, which the guard and the adapter both ask', async () => {
    const req = await createPayloadRequest({ payload })
    const body = {
      contactPhone: '+13125550100',
      customerEmail: `admitted-${stamp}@example.test`,
      fulfillment: {
        address: {
          country: 'US',
          locality: 'Springfield',
          postalCode: '62701',
          recipient: 'Gus Guest',
          region: 'IL',
          streetAddress: '1 State St',
        },
        method: 'ship',
      },
    }
    const first = await validateCheckoutRequest({ body, req })
    expect(await validateCheckoutRequest({ body, req })).toBe(first)
  })
})

describe('a paid transaction', () => {
  it('becomes one order, once, with the cart closed, the coupon counted and the customer mailed', async () => {
    const customer = await createUser(['member'])
    const coupon = (await payload.create({
      collection: 'coupons',
      data: { code: `paid-${stamp}`, kind: 'fixed', value: 500 } as never,
      overrideAccess: true,
    })) as Coupon
    const cart = await cartFor(customer, [{ product: product.id, quantity: 2 }])
    const transaction = (await payload.create({
      collection: 'transactions',
      data: {
        amount: 3900,
        cart: cart.id,
        contactPhone: '+13125550100',
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'ship',
        items: [{ product: product.id, quantity: 2 }],
        lines: {
          subtotal: 4000,
          total: 3900,
          discounts: [
            {
              kind: 'coupon',
              label: coupon.code,
              amount: 500,
              coupon: coupon.id,
            },
          ],
          tax: { amount: 0, included: false, rate: 0 },
          shipping: { label: 'Domestic', amount: 400, weight: 600 },
        },
        paymentMethod: 'stripe',
        billingAddress: {
          country: 'US',
          locality: 'Springfield',
          postalCode: '62701',
          recipient: 'Ada Customer',
          region: 'IL',
          streetAddress: '1 State St',
        },
        status: 'pending',
        stripe: { customerID: 'cus_test', paymentIntentID: `pi_${stamp}` },
      } as never,
      overrideAccess: true,
    })) as Transaction
    const paymentIntent = { amount: 3900, currency: 'usd', id: `pi_${stamp}` }

    const mailsTo = (to: string, since: number) =>
      readdirSync(sinkDir)
        .sort()
        .slice(since)
        .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
        .filter((mail) => mail.to === to)
    await deliverQueuedMail(payload)
    const before = readdirSync(sinkDir).length
    const req = await createPayloadRequest({ payload })
    const order = await recordOrder({
      payment: {
        cardBrand: 'visa',
        cardLast4: '4242',
        method: 'card',
        paidAt: '2026-09-18T12:00:00.000Z',
        status: 'paid',
      },
      paymentIntent,
      req,
      transaction,
    })
    expect(order.status).toBe('processing')
    expect(order.payment).toMatchObject({
      cardBrand: 'visa',
      cardLast4: '4242',
      method: 'card',
      status: 'paid',
    })
    expect(order.amount).toBe(3900)
    expect(order.fulfillmentMethod).toBe('ship')
    expect(order.contactPhone).toBe('+13125550100')
    expect(order.shippingAddress?.locality).toBe('Springfield')
    expect(order.lines?.total).toBe(3900)
    expect(order.items?.map((item) => item.quantity)).toEqual([2])

    const closed = await payload.findByID({
      collection: 'carts',
      id: cart.id,
      overrideAccess: true,
    })
    expect(closed.purchasedAt).toBeTruthy()
    const paid = (await payload.findByID({
      collection: 'transactions',
      depth: 0,
      id: transaction.id,
      overrideAccess: true,
    })) as Transaction
    expect(paid.status).toBe('succeeded')
    expect(String(paid.order)).toBe(String(order.id))
    const redeemed = await payload.findByID({
      collection: 'coupons',
      id: coupon.id,
      overrideAccess: true,
    })
    expect(redeemed.redemptions).toBe(1)

    // The customer's confirmation; staff hear too, on the hold's own test.
    await deliverQueuedMail(payload)
    const [mail, ...rest] = mailsTo(customer.email, before)
    expect(rest).toEqual([])
    expect(mail.subject).toMatch(/confirmed/)
    expect(mail.text).toContain(`Book ${stamp} × 2`)
    expect(mail.text).toContain('$39.00')
    expect(mail.text).toContain('Springfield')

    // Stripe's webhook arriving after the browser finds the order and adds nothing.
    const again = await recordOrder({
      paymentIntent,
      req: await createPayloadRequest({ payload }),
      transaction,
    })
    expect(String(again.id)).toBe(String(order.id))
    await deliverQueuedMail(payload)
    expect(mailsTo(customer.email, before)).toHaveLength(1)
    expect(
      (
        await payload.findByID({
          collection: 'coupons',
          id: coupon.id,
          overrideAccess: true,
        })
      ).redemptions,
    ).toBe(1)
  })
})

describe('a card payment that does not match its transaction', () => {
  it('records no order, fails the transaction, and tells staff once', async () => {
    const staff = await createUser(['admin'])
    const customer = await createUser(['member'])
    const cart = await cartFor(customer, [{ product: product.id, quantity: 1 }])
    const intentId = `pi_mismatch_${stamp}`
    const transaction = (await payload.create({
      collection: 'transactions',
      data: {
        amount: 2000,
        cart: cart.id,
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'ship',
        items: [{ product: product.id, quantity: 1 }],
        paymentMethod: 'stripe',
        status: 'pending',
        stripe: { customerID: 'cus_test', paymentIntentID: intentId },
      } as never,
      overrideAccess: true,
    })) as Transaction
    // Changed at Stripe after checkout: more than the store opened it for.
    const paymentIntent = { amount: 9900, currency: 'usd', id: intentId }

    const staffMails = (since: number) =>
      readdirSync(sinkDir)
        .sort()
        .slice(since)
        .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
        .filter(
          (mail) =>
            mail.to === staff.email && /did not match/.test(mail.subject),
        )
    await deliverQueuedMail(payload)
    const before = readdirSync(sinkDir).length

    const attempt = async () =>
      recordOrder({
        paymentIntent,
        req: await createPayloadRequest({ payload }),
        transaction,
      }).then(
        () => null,
        (error: unknown) => error,
      )
    const first = await attempt()
    expect(isPaymentMismatch(first)).toBe(true)

    const failed = (await payload.findByID({
      collection: 'transactions',
      depth: 0,
      id: transaction.id,
      overrideAccess: true,
    })) as Transaction
    expect(failed.status).toBe('failed')
    expect(failed.order ?? null).toBeNull()
    const orders = await payload.find({
      collection: 'orders',
      overrideAccess: true,
      where: { transactions: { equals: transaction.id } },
    })
    expect(orders.totalDocs).toBe(0)

    await deliverQueuedMail(payload)
    const [mail, ...rest] = staffMails(before)
    expect(rest).toEqual([])
    expect(mail.text).toContain(intentId)
    expect(mail.text).toContain('$99.00')
    expect(mail.text).toContain('$20.00')

    // The webhook arriving after the browser is refused the same way, and
    // staff are not told twice.
    expect(isPaymentMismatch(await attempt())).toBe(true)
    await deliverQueuedMail(payload)
    expect(staffMails(before)).toHaveLength(1)
  })
})

describe("a Spanish customer's mail", () => {
  it('is in Spanish, its amounts and dates written for Spanish', async () => {
    const customer = await createUser(['member'])
    await payload.update({
      collection: 'users',
      id: customer.id,
      data: { preferredLocale: 'es' } as never,
      overrideAccess: true,
    })
    const cart = await cartFor(customer, [{ product: product.id, quantity: 3 }])
    const transaction = (await payload.create({
      collection: 'transactions',
      data: {
        amount: 6840,
        cart: cart.id,
        contactPhone: '+13125550100',
        currency: 'USD',
        customer: customer.id,
        fulfillmentMethod: 'ship',
        items: [{ product: product.id, quantity: 3 }],
        lines: {
          subtotal: 6000,
          total: 6840,
          discounts: [
            { kind: 'volume', label: '10% off', amount: 600, percent: 10 },
          ],
          tax: { amount: 540, included: false, rate: 10 },
          shipping: { label: 'Doméstico', amount: 900, weight: 900 },
        },
        paymentMethod: 'stripe',
        billingAddress: {
          country: 'US',
          locality: 'Springfield',
          postalCode: '62701',
          recipient: 'Ada',
          region: 'IL',
          streetAddress: '1 State St',
        },
        status: 'pending',
        stripe: { customerID: 'cus_test', paymentIntentID: `pi_es_${stamp}` },
      } as never,
      overrideAccess: true,
    })) as Transaction
    const mailsTo = (since: number) =>
      readdirSync(sinkDir)
        .sort()
        .slice(since)
        .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
        .filter((mail) => mail.to === customer.email)
    const spanish = getFormattingLocale('es', getSiteCountry(payload))
    const money = (amount: number) => formatAmount(amount, 'USD', spanish)

    let before = readdirSync(sinkDir).length
    const order = await recordOrder({
      payment: { method: 'card', status: 'paid' },
      paymentIntent: { amount: 6840, currency: 'usd', id: `pi_es_${stamp}` },
      req: await createPayloadRequest({ payload }),
      transaction,
    })
    await deliverQueuedMail(payload)
    const number = formatOrderNumber(order.id)
    const [confirmation] = mailsTo(before)
    expect(confirmation?.subject).toBe(`Pedido ${number} confirmado`)
    for (const words of [
      `Hemos recibido su pedido ${number}.`,
      'Estimado/a Ada Customer',
      `Book ${stamp} × 3`,
      'Subtotal del pedido',
      'Descuento por volumen, 10% menos',
      'Impuestos (10%)',
      'Doméstico',
      'Enviar a 1 State St, Springfield, US',
      money(6840),
      money(-600),
    ]) {
      expect(confirmation?.text).toContain(words)
    }
    expect(confirmation?.text).not.toContain('$68.40')

    before = readdirSync(sinkDir).length
    await payload.update({
      collection: 'orders',
      id: order.id,
      data: { fulfillment: { status: 'shipped' } } as never,
      overrideAccess: true,
    })
    await deliverQueuedMail(payload)
    const [shipped] = mailsTo(before)
    expect(shipped?.subject).toBe(`Su pedido ${number} está en camino`)
    expect(shipped?.text).toContain('Esto es lo que contiene el paquete.')
    expect(shipped?.text).toContain(money(6840))

    before = readdirSync(sinkDir).length
    await sendOrderUpdate(payload, order, {
      kind: 'declined',
      payAgainBy: new Date('2026-09-27T15:00:00.000Z'),
    })
    await deliverQueuedMail(payload)
    const [declined] = mailsTo(before)
    expect(declined?.subject).toBe(`Pedido ${number}: su tarjeta fue rechazada`)
    expect(declined?.text).toContain(`rechazó el cargo de ${money(6840)}`)
    expect(declined?.text).toContain('hasta el 27 de septiembre de 2026')
    expect(declined?.text).toContain('Pagar de nuevo')
  })

  it('words an item whose product is gone in Spanish', async () => {
    expect(
      await buildMailItems(payload, [
        { product: crypto.randomUUID(), quantity: 1 },
      ]),
    ).toEqual([{ quantity: 1, title: null }])
    const to = `gone-${stamp}@example.test`
    const before = readdirSync(sinkDir).length
    await sendOrderShippedEmail({
      currency: 'USD',
      customerEmail: to,
      customerLocale: 'es',
      customerName: 'Ada Customer',
      items: [{ quantity: 1, title: null }],
      orderNumber: 'A1',
      payload,
      total: 2000,
    })
    await deliverQueuedMail(payload)
    const mail = readdirSync(sinkDir)
      .sort()
      .slice(before)
      .map((file) => JSON.parse(readFileSync(join(sinkDir, file), 'utf8')))
      .find((each) => each.to === to)
    expect(mail?.text).toContain('Artículo × 1')
    expect(mail?.text).not.toContain('Item')
  })
})

describe("an erased account's checkouts", () => {
  it('deletes the unfinished ones and keeps a paid one', async () => {
    const customer = await createUser(['member'])
    const cart = await cartFor(customer, [{ product: product.id, quantity: 1 }])
    const checkout = (status: string) =>
      payload.create({
        collection: 'transactions',
        data: {
          amount: 2000,
          cart: cart.id,
          contactPhone: '+13125550100',
          currency: 'USD',
          customer: customer.id,
          customerEmail: customer.email,
          fulfillmentMethod: 'pickup',
          items: [{ product: product.id, quantity: 1 }],
          lines: { subtotal: 2000, total: 2000 },
          paymentMethod: 'stripe',
          status,
        } as never,
        overrideAccess: true,
      })
    const pending = await checkout('pending')
    const failed = await checkout('failed')
    const paid = await checkout('succeeded')

    await payload.update({
      collection: 'users',
      data: { erasedAt: new Date().toISOString() } as never,
      id: customer.id,
      overrideAccess: true,
    })

    const left = await payload.find({
      collection: 'transactions',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      where: { id: { in: [pending.id, failed.id, paid.id] } },
    })
    expect(left.docs.map(({ id }) => id)).toEqual([paid.id])
  })
})
