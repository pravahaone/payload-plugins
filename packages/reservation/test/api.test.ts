import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  cancelRegistration,
  fetchCheckInAnswerByCode,
  recordCheckInPayment,
  recordCheckInWaiver,
  requestStay,
  startBookingCheckout,
  undoCheckIn,
} from '../src/api'
import { fetchOpenEvents } from '../src/api/registrations'
import { fetchStays } from '../src/api/stays'
import {
  checkInByCodeEndpoint,
  checkInPaymentEndpoint,
  checkInWaiverEndpoint,
} from '../src/endpoints/check-in'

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
  it('reads a list as the signed-in person, and keeps nothing where the server did not answer well', async () => {
    vi.stubGlobal(
      'fetch',
      answer(200, { docs: [{ id: 1, status: 'confirmed' }] }),
    )
    expect(await fetchStays(7)).toEqual([{ id: 1, status: 'confirmed' }])
    expect(calls[0]!.url).toMatch(
      /\/api\/reservations\?where\[customer\]\[equals\]=7&depth=2&limit=0&sort=-startTime$/,
    )
    expect(calls[0]!.init).toMatchObject({ credentials: 'include' })

    vi.stubGlobal('fetch', answer(403, { errors: [{ message: 'no' }] }))
    expect(await fetchOpenEvents('es')).toBeNull()
    expect(calls[1]!.url).toMatch(/&locale=es$/)
  })

  it('sends a change as JSON and answers with the record, or with the refusal for the page to word', async () => {
    vi.stubGlobal('fetch', answer(201, { id: 9, status: 'pending' }))
    const placed = await requestStay({
      endTime: '2030-01-03T00:00:00.000Z',
      locationId: 2,
      party: [],
      purpose: 'family-visit',
      startTime: '2030-01-01T00:00:00.000Z',
      waiverAccepted: true,
    })
    expect(placed).toEqual({ ok: true, result: { id: 9, status: 'pending' } })
    expect(calls[0]).toMatchObject({
      init: {
        headers: { 'Content-Type': 'application/json' },
        method: 'POST',
      },
    })
    expect(calls[0]!.url).toMatch(/\/api\/reservations\/request$/)
    expect(JSON.parse(String(calls[0]!.init?.body))).toMatchObject({
      locationId: 2,
      waiverAccepted: true,
    })

    calls.length = 0
    const refusal = { errors: [{ message: 'Too late to cancel.' }] }
    vi.stubGlobal('fetch', answer(400, refusal))
    expect(await cancelRegistration(4)).toEqual({ ok: false, refused: refusal })
    expect(calls[0]).toMatchObject({ init: { method: 'PATCH' } })
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({
      status: 'cancelled',
    })
  })

  it('carries a DELETE with no body, and an amount in the smallest unit', async () => {
    vi.stubGlobal('fetch', answer(200, { id: 4 }))
    expect((await undoCheckIn(4, 'row-1')).ok).toBe(true)
    expect(calls[0]!.url).toMatch(/\/api\/registrations\/4\/check-in\/row-1$/)
    expect(calls[0]!.init).toEqual({
      credentials: 'include',
      headers: {},
      method: 'DELETE',
    })

    await recordCheckInPayment(4, { amount: 1250, method: 'cash' })
    expect(JSON.parse(String(calls[1]!.init?.body))).toEqual({
      amount: 1250,
      method: 'cash',
    })
  })

  it('calls the check-in endpoints at the paths they are mounted on', async () => {
    vi.stubGlobal('fetch', answer(200, { id: 4 }))
    await fetchCheckInAnswerByCode('RSV-CODE', 'en')
    await recordCheckInPayment(4, { amount: 100, method: 'cash' })
    await recordCheckInWaiver(4, { locale: 'en' })
    const mounted = [
      checkInByCodeEndpoint.path.replace(':code', 'RSV-CODE'),
      checkInPaymentEndpoint.path.replace(':id', '4'),
      checkInWaiverEndpoint.path.replace(':id', '4'),
    ]
    expect(
      calls.map(({ url }) => new URL(url, 'http://site.example').pathname),
    ).toEqual(mounted.map((path) => `/api/registrations${path}`))
  })

  it('answers a checkout with the page to go to, and a refusal otherwise', async () => {
    vi.stubGlobal('fetch', answer(200, { url: 'https://checkout.example/s' }))
    expect(
      await startBookingCheckout({
        collection: 'registrations',
        id: 4,
        locale: 'es',
      }),
    ).toEqual({
      ok: true,
      result: { url: 'https://checkout.example/s' },
    })
    expect(calls[0]!.url).toMatch(/\/api\/registrations\/4\/checkout$/)
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ locale: 'es' })

    vi.stubGlobal('fetch', answer(200, {}))
    expect(
      await startBookingCheckout({
        collection: 'reservations',
        id: 4,
        locale: 'en',
      }),
    ).toEqual({ ok: false, refused: null })
  })
})
