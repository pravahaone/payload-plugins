import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { inviteRelationshipEndpoint } from '../src/users/endpoints/relationship-invitations'
import { getAnswer } from './answer'

// The daily cap on invitations, per member: the account and `payload.kv`
// are kept in memory, and the clock is set by hand.

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
/** The invitations one member may send in a day. */
const DAILY_CAP = 10

// No database: the lock and its transaction run the work as it stands.
vi.mock('@pravahaone/shared/payload', async (original) => ({
  ...(await original<typeof import('@pravahaone/shared/payload')>()),
  lockRow: () => Promise.resolve(),
  withTransaction: (_req: unknown, work: () => Promise<unknown>) => work(),
}))

vi.mock('../src/email/email-locale', () => ({ resolveEmailLocale: () => 'en' }))

vi.mock('../src/account/relationship-invitations', async (original) => ({
  ...(await original<
    typeof import('../src/account/relationship-invitations')
  >()),
  buildInvitationUrl: () => 'https://site.test/invitation',
}))

const store = new Map<string, unknown>()
const payload = {
  // Each invitation is withdrawn at once, so only the daily cap counts.
  findByID: () => Promise.resolve({ id: 'member' }),
  kv: {
    get: (key: string) => Promise.resolve(store.get(key) ?? null),
    set: (key: string, value: unknown) => {
      store.set(key, value)
      return Promise.resolve()
    },
  },
  logger: { error: vi.fn() },
  update: () => Promise.resolve({}),
}

const invite = async () =>
  (
    await getAnswer(
      inviteRelationshipEndpoint.handler({
        data: { type: 'sibling' },
        payload,
        user: { id: 'member' },
      } as never),
    )
  ).status

// 11 PM in London, 8 AM the next day in Tokyo, 5 PM in Chicago.
const start = new Date('2026-10-16T23:00:00.000Z').getTime()
const at = (offset: number) => vi.setSystemTime(start + offset)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  at(0)
})

afterEach(() => {
  vi.useRealTimers()
  store.clear()
})

describe('relationship invitations', () => {
  it('counts the cap over the 24 hours since the first, not the calendar day', async () => {
    for (let sent = 0; sent < DAILY_CAP; sent += 1) {
      expect(await invite()).toBe(200)
    }
    expect(await invite()).toBe(429)

    // Past midnight UTC, two hours on: still the same 24 hours.
    at(2 * HOUR)
    expect(await invite()).toBe(429)

    at(DAY - 1)
    expect(await invite()).toBe(429)

    at(DAY)
    expect(await invite()).toBe(200)
  })
})
