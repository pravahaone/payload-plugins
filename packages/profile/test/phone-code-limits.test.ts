import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import en from '../messages/en.json' with { type: 'json' }
import { requestPhoneVerificationEndpoint } from '../src/users/endpoints/request-phone-verification'
import { getAnswer } from './answer'

// The endpoint's own limits, per account: the rows, the gateway and Better
// Auth are fakes, `payload.kv` a map, and the clock is set by hand.

// Hoisted with the mocks that read them: two unverified numbers on the one
// account, and the gateway's send.
const { FIRST, SECOND, sendPhoneNumberOTP } = vi.hoisted(() => ({
  FIRST: '+13125550134',
  SECOND: '+13125550135',
  sendPhoneNumberOTP: vi.fn(),
}))

const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
/** The codes one account may have texted in a day. */
const DAILY_CAP = 10

vi.mock('@pravahaone/payload-messaging/server', () => ({
  isSmsConfigured: () => true,
}))

// No database: the lock and its transaction run the work as it stands.
vi.mock('@pravahaone/shared/payload', async (original) => ({
  ...(await original<typeof import('@pravahaone/shared/payload')>()),
  lockRow: () => Promise.resolve(),
  withTransaction: (_req: unknown, work: () => Promise<unknown>) => work(),
}))

vi.mock('../src/auth/instance', () => ({
  getAuth: () => ({ api: { sendPhoneNumberOTP } }),
}))

vi.mock('../src/account/phones', () => ({
  getPhoneOwner: () => Promise.resolve(undefined),
  listPhoneRows: () =>
    Promise.resolve([
      { number: FIRST, verified: false },
      { number: SECOND, verified: false },
    ]),
  normalizePhoneNumber: (value: string) => value,
  // The site texts the United States and Canada alone.
  canTextNumber: (value: string) => value.startsWith('+1'),
  updatePhoneRows: () => Promise.resolve([]),
}))

const store = new Map<string, unknown>()
const payload = {
  kv: {
    get: (key: string) => Promise.resolve(store.get(key) ?? null),
    set: (key: string, value: unknown) => {
      store.set(key, value)
      return Promise.resolve()
    },
  },
  logger: { error: vi.fn() },
}

/** The answer's status, and a refusal's key and countdown from its data. */
const ask = async (data: Record<string, unknown>) => {
  const response = await getAnswer(
    requestPhoneVerificationEndpoint.handler({
      data,
      payload,
      user: { id: 'member' },
    } as never),
  )
  const body = (await response.json()) as {
    errors?: {
      data?: { refusal?: { key: string }; retryAfterMs?: number }
      message?: string
    }[]
  }
  return {
    data: body.errors?.[0]?.data,
    message: body.errors?.[0]?.message,
    status: response.status,
  }
}

const start = new Date('2026-10-16T09:00:00.000Z').getTime()
const at = (offset: number) => vi.setSystemTime(start + offset)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  at(0)
})

afterEach(() => {
  vi.useRealTimers()
  store.clear()
  sendPhoneNumberOTP.mockClear()
})

describe('request-phone-verification', () => {
  it('refuses a missing or empty number before counting anything', async () => {
    for (const data of [{}, { number: '' }, { number: 7 }]) {
      const refused = await ask(data)
      expect(refused.status).toBe(400)
      expect(refused.data?.refusal?.key).toBe('profile.refusals.invalidPhone')
    }
    expect(store.size).toBe(0)
  })

  it('refuses a number in a country the site does not text, before counting', async () => {
    const refused = await ask({ number: '+882100000000' })
    expect(refused.status).toBe(400)
    expect(refused.data?.refusal?.key).toBe(
      'profile.refusals.phoneCountryNotTexted',
    )
    expect(store.size).toBe(0)
    expect(sendPhoneNumberOTP).not.toHaveBeenCalled()
  })

  it('waits a full minute per account, whichever number is asked for', async () => {
    expect((await ask({ number: FIRST })).status).toBe(200)

    at(MINUTE - 1)
    const early = await ask({ number: SECOND })
    expect(early.status).toBe(429)
    expect(early.data?.refusal?.key).toBe('profile.refusals.codeSentRecently')
    // The words for a caller that has no page of the plugin's to word it.
    expect(early.message).toBe(en.profile.refusals.codeSentRecently)
    expect(early.data?.retryAfterMs).toBe(1)

    at(MINUTE)
    expect((await ask({ number: SECOND })).status).toBe(200)
    expect(sendPhoneNumberOTP).toHaveBeenCalledTimes(2)
  })

  it('stops at the daily cap, with no countdown, and starts again a day after the first', async () => {
    for (let sent = 0; sent < DAILY_CAP; sent += 1) {
      at(sent * MINUTE)
      expect((await ask({ number: FIRST })).status).toBe(200)
    }

    at(DAILY_CAP * MINUTE)
    const capped = await ask({ number: SECOND })
    expect(capped.status).toBe(429)
    expect(capped.data?.refusal?.key).toBe('profile.refusals.tooManyCodesToday')
    expect(capped.data?.retryAfterMs).toBeUndefined()

    at(DAY - 1)
    expect((await ask({ number: SECOND })).status).toBe(429)

    at(DAY)
    expect((await ask({ number: SECOND })).status).toBe(200)
    expect(sendPhoneNumberOTP).toHaveBeenCalledTimes(DAILY_CAP + 1)
  })
})
