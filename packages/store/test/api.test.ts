import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  cancelOrder,
  confirmOrderPaidAgain,
  fetchOrders,
  payOrderAgain,
  fetchCartQuote,
} from '../src/api'
import { STORE_PAYMENT_METHODS } from '../src/client/react'

type Call = { init?: RequestInit; url: string }

const answer = (
  status: number,
  body: unknown,
): ((url: string, init?: RequestInit) => Promise<Response>) => {
  return async (url, init) => {
    calls.push({ init, url })
    return new Response(body === undefined ? null : JSON.stringify(body), {
      headers: { 'Content-Type': 'application/json' },
      status,
    })
  }
}

const calls: Call[] = []

afterEach(() => {
  calls.length = 0
  vi.unstubAllGlobals()
})

describe('the requests', () => {
  it('prices the cart as it would be ordered, and rejects with the reason where the server refused', async () => {
    const priced = { coupon: null, couponRefusal: null, quote: { total: 12 } }
    vi.stubGlobal('fetch', answer(200, priced))
    const controller = new AbortController()
    expect(
      await fetchCartQuote({
        coupon: '',
        fulfillment: { method: 'pickup', pickupLocationId: '3' },
        locale: 'hi',
        signal: controller.signal,
      }),
    ).toEqual(priced)
    expect(calls[0]!.url).toMatch(/\/api\/carts\/quote\?locale=hi$/)
    expect(calls[0]!.init).toMatchObject({
      credentials: 'include',
      method: 'POST',
      signal: controller.signal,
    })
    // An empty code is no coupon.
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({
      coupon: null,
      fulfillment: { method: 'pickup', pickupLocationId: '3' },
    })

    // A refusal rejects with the server's answer, for the page to word.
    vi.stubGlobal('fetch', answer(400, { errors: [{ message: 'no' }] }))
    await expect(
      fetchCartQuote({
        fulfillment: { method: 'ship', addressId: '1' },
        locale: 'en',
      }),
    ).rejects.toThrow('{"errors":[{"message":"no"}]}')
  })

  it('reads the customer’s orders newest first, and keeps nothing where the server did not answer well', async () => {
    vi.stubGlobal(
      'fetch',
      answer(200, { docs: [{ id: 1, status: 'processing' }] }),
    )
    expect(await fetchOrders(7)).toEqual([{ id: 1, status: 'processing' }])
    expect(calls[0]!.url).toMatch(
      /\/api\/orders\?where\[customer\]\[equals\]=7&depth=1&limit=0&sort=-createdAt$/,
    )
    expect(calls[0]!.init).toMatchObject({ credentials: 'include' })

    vi.stubGlobal('fetch', answer(403, { errors: [{ message: 'no' }] }))
    expect(await fetchOrders(7)).toBeNull()
  })

  it('cancels, pays again and reports the payment on the order’s own routes, answering with the body or the refusal', async () => {
    vi.stubGlobal('fetch', answer(200, { money: 'released' }))
    expect(await cancelOrder(4)).toEqual({
      ok: true,
      result: { money: 'released' },
    })
    expect(calls[0]!.url).toMatch(/\/api\/orders\/4\/cancel$/)
    expect(calls[0]!.init).toMatchObject({ method: 'POST' })

    calls.length = 0
    const page = 'https://checkout.stripe.com/c/pay/cs_test_1'
    vi.stubGlobal('fetch', answer(200, { url: page }))
    expect(await payOrderAgain('4', 'es')).toEqual({
      ok: true,
      result: { url: page },
    })
    expect(calls[0]!.url).toMatch(/\/api\/orders\/4\/pay-again$/)
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ locale: 'es' })

    calls.length = 0
    const refusal = { errors: [{ message: 'Already paid.' }] }
    vi.stubGlobal('fetch', answer(409, refusal))
    expect(await confirmOrderPaidAgain(4, 'cs_test_1')).toEqual({
      ok: false,
      refused: refusal,
    })
    expect(calls[0]!.url).toMatch(/\/api\/orders\/4\/paid$/)
    expect(calls[0]!.init).toMatchObject({
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    })
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({
      sessionID: 'cs_test_1',
    })
  })

  it('declares the two payment methods for the provider, the card first', () => {
    expect(STORE_PAYMENT_METHODS.map((method) => method.name)).toEqual([
      'stripe',
      'pickup',
    ])
  })
})
