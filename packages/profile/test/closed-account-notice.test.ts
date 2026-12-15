import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { BasePayload } from 'payload'

import { validateUserInfo } from '../src/account/email-claim'
import { sendHeldAddressNotice } from '../src/auth/closed-account-notice'
import { assertTermsAccepted } from '../src/auth/magic-link-guard'

// A closed account's address, typed at a sign-in or sign-up screen, is told
// by mail how to come back; the screen says what it says to anyone.

const DAY_MS = 24 * 60 * 60 * 1000
const closedAt = new Date('2026-12-01T15:00:00Z')

const sent: {
  email: string
  kind: string
  values?: Record<string, string>
}[] = []

// No database: the request is the payload alone, and the lock and its
// transaction run the work as it stands.
vi.mock('payload', async (original) => ({
  ...(await original<typeof import('payload')>()),
  createPayloadRequest: async ({ payload }: { payload: unknown }) => ({
    payload,
  }),
}))

vi.mock('@pravahaone/shared/payload', async (original) => ({
  ...(await original<typeof import('@pravahaone/shared/payload')>()),
  lockRow: () => Promise.resolve(),
  withTransaction: (_req: unknown, work: () => Promise<unknown>) => work(),
}))

vi.mock('../src/auth/auth-mail', () => ({
  runTaskAfterResponse: async (_payload: unknown, task: () => Promise<void>) =>
    task(),
  sendAuthMessage: async (
    _payload: unknown,
    message: (typeof sent)[number],
  ) => {
    sent.push(message)
  },
}))

const makePayload = (owner: Record<string, unknown> | undefined) => {
  const kept = new Map<string, unknown>()
  return {
    config: {
      admin: { timezones: { defaultTimezone: 'America/Chicago' } },
      custom: {},
      localization: { defaultLocale: 'en', localeCodes: ['en', 'hi'] },
    },
    findOne: vi.fn().mockResolvedValue(owner ?? null),
    kv: {
      get: vi.fn(async (key: string) => kept.get(key) ?? null),
      set: vi.fn(async (key: string, value: unknown) => {
        kept.set(key, value)
      }),
    },
    logger: { error: vi.fn() },
  } as unknown as BasePayload
}

const closed = (extra: Record<string, unknown> = {}) => ({
  id: 'member-1',
  deletedAt: closedAt.toISOString(),
  email: 'gone@example.test',
  emails: [{ address: 'gone@example.test', isPrimary: true }],
  ...extra,
})

describe('the notice to a closed account', () => {
  beforeEach(() => {
    sent.length = 0
    vi.useFakeTimers()
    vi.setSystemTime(new Date(closedAt.getTime() + 3 * DAY_MS))
    return () => vi.useRealTimers()
  })

  it('tells the address when the account was closed and until when it can be restored', async () => {
    await sendHeldAddressNotice(makePayload(closed()), ' Gone@Example.test ')

    expect(sent).toEqual([
      {
        email: 'gone@example.test',
        kind: 'closedAccount',
        locale: 'en',
        values: { closed: 'December 1, 2026', until: 'December 31, 2026' },
      },
    ])
  })

  it('writes once a day to one address, however often it is typed', async () => {
    const payload = makePayload(closed())

    await sendHeldAddressNotice(payload, 'gone@example.test')
    await sendHeldAddressNotice(payload, 'gone@example.test')
    vi.setSystemTime(Date.now() + DAY_MS - 1000)
    await sendHeldAddressNotice(payload, 'gone@example.test')
    expect(sent).toHaveLength(1)

    vi.setSystemTime(Date.now() + 2000)
    await sendHeldAddressNotice(payload, 'gone@example.test')
    expect(sent).toHaveLength(2)
  })

  it('writes once a day to one account, whichever of its addresses is typed', async () => {
    const payload = makePayload(
      closed({
        emails: [
          { address: 'gone@example.test', isPrimary: true },
          { address: 'also-gone@example.test', isPrimary: false },
        ],
      }),
    )

    await sendHeldAddressNotice(payload, 'gone@example.test')
    await sendHeldAddressNotice(payload, 'also-gone@example.test')
    expect(sent.map((message) => message.email)).toEqual(['gone@example.test'])
    expect(
      await payload.kv.get('profile:closed-notice:member-1'),
    ).not.toBeNull()
  })

  it("tells a live account's added address that it does not sign in", async () => {
    await sendHeldAddressNotice(
      makePayload(
        closed({
          deletedAt: null,
          email: 'main@example.test',
          emails: [
            { address: 'main@example.test', isPrimary: true },
            { address: 'gone@example.test', isPrimary: false },
          ],
        }),
      ),
      'gone@example.test',
    )
    expect(sent).toEqual([
      { email: 'gone@example.test', kind: 'addedAddress', locale: 'en' },
    ])
  })

  it("writes to nobody else: an open account's sign-in address, an unknown address, one past its window, erased or memorialized", async () => {
    await sendHeldAddressNotice(
      makePayload(closed({ deletedAt: null })),
      'gone@example.test',
    )
    await sendHeldAddressNotice(makePayload(undefined), 'gone@example.test')
    await sendHeldAddressNotice(
      makePayload(closed({ erasedAt: closedAt.toISOString() })),
      'gone@example.test',
    )
    await sendHeldAddressNotice(
      makePayload(closed({ memorializedAt: closedAt.toISOString() })),
      'gone@example.test',
    )
    vi.setSystemTime(new Date(closedAt.getTime() + 31 * DAY_MS))
    await sendHeldAddressNotice(makePayload(closed()), 'gone@example.test')

    expect(sent).toEqual([])
  })
})

describe('the doors a closed account is told at', () => {
  beforeEach(() => {
    sent.length = 0
  })

  const knock = (payload: BasePayload, path: string) =>
    (
      assertTermsAccepted(() => payload) as unknown as (
        ctx: unknown,
      ) => Promise<{ response?: unknown }>
    )({
      body: { email: 'gone@example.test' },
      context: {
        // Better Auth cannot see a closed account.
        internalAdapter: { findUserByEmail: async () => null },
        runInBackgroundOrAwait: (work: Promise<unknown>) => work,
      },
      path,
      returnHeaders: true,
    })

  const justClosed = () => closed({ deletedAt: new Date().toISOString() })

  it('writes from sign-up, sign-in, the emailed link and code, each reset and a resent verification', async () => {
    for (const path of [
      '/sign-up/email',
      '/sign-in/email',
      '/sign-in/magic-link',
      '/email-otp/send-verification-otp',
      '/request-password-reset',
      '/email-otp/request-password-reset',
      '/forget-password/email-otp',
      '/send-verification-email',
    ]) {
      sent.length = 0
      await knock(makePayload(justClosed()), path)
      expect(sent, path).toHaveLength(1)
    }
  })

  it('answers as it answers any address when the notice cannot be written', async () => {
    const payload = makePayload(justClosed())
    Object.assign(payload.kv, {
      get: () => Promise.reject(new Error('The store is down.')),
    })
    const answer = await knock(payload, '/sign-in/magic-link')
    expect(answer.response).toEqual({ status: true })
    expect(sent).toEqual([])
    expect(payload.logger.error).toHaveBeenCalledOnce()
  })

  it('answers the emailed link as it answers any address, and leaves other routes alone', async () => {
    const answer = await knock(makePayload(justClosed()), '/sign-in/magic-link')
    expect(answer.response).toEqual({ status: true })

    sent.length = 0
    const other = await knock(makePayload(justClosed()), '/update-user')
    expect(other.response).toBeUndefined()
    expect(sent).toEqual([])
  })
})

describe('a closed account signing in with a provider', () => {
  beforeEach(() => {
    sent.length = 0
  })

  const signUp = (payload: BasePayload, method: string) =>
    validateUserInfo(() => payload)!(
      {
        source: { action: 'create-user', method },
        user: { email: 'gone@example.test' },
      } as never,
      {} as never,
    )

  it('is refused as before, and its address is told how to come back', async () => {
    const payload = makePayload(closed({ deletedAt: new Date().toISOString() }))
    const answer = await signUp(payload, 'oauth')
    expect(answer).toMatchObject({ error: 'EMAIL_CLAIMED_BY_ANOTHER_PROFILE' })
    expect(sent.map((message) => message.kind)).toEqual(['closedAccount'])
  })

  it('leaves the email sign-up to its own door, which already writes', async () => {
    await signUp(
      makePayload(closed({ deletedAt: new Date().toISOString() })),
      'email-password',
    )
    expect(sent).toEqual([])
  })
})
