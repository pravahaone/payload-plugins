import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  sendSignInAddedNoticeOnCreate,
  sendSignInAddedNotice,
} from '../src/auth/sign-in-added-notice'

// A way in added to an account is news to its owner: a password reset
// leaves it in place.

const sendAuthMessage = vi.fn()
vi.mock('../src/auth/auth-mail', () => ({
  sendAuthMessage: (...args: unknown[]) => sendAuthMessage(...args),
}))

const DAY_MS = 24 * 60 * 60 * 1000

const payloadFor = (createdAt: string) => ({
  config: {
    localization: { defaultLocale: 'en', localeCodes: ['en'] },
    serverURL: 'https://site.test',
  },
  findByID: vi.fn().mockResolvedValue({
    createdAt,
    email: 'owner@example.test',
  }),
  logger: { error: vi.fn() },
})

type Args = Parameters<typeof sendSignInAddedNoticeOnCreate>[0]

const create = (slug: string, doc: Record<string, unknown>, age = DAY_MS) => {
  const payload = payloadFor(new Date(Date.now() - age).toISOString())
  return sendSignInAddedNoticeOnCreate({
    collection: { slug } as Args['collection'],
    context: {},
    doc: { id: 'row-1', user: 'member-1', ...doc },
    operation: 'create',
    previousDoc: {} as Args['previousDoc'],
    req: { payload } as unknown as Args['req'],
  } as Args)
}

const mailed = () => sendAuthMessage.mock.calls[0]?.[1]

describe('the mail when a way in is added', () => {
  beforeEach(() => sendAuthMessage.mockReset())

  it('names a passkey, a provider and a password, and points at Security', async () => {
    await create('passkeys', {})
    expect(mailed()).toMatchObject({
      email: 'owner@example.test',
      kind: 'signInAdded',
      url: 'https://site.test/en/account/security',
      values: { method: 'A passkey' },
    })

    sendAuthMessage.mockReset()
    await create('accounts', { providerId: 'google' })
    expect(mailed().values.method).toBe('Sign-in with Google')

    sendAuthMessage.mockReset()
    await create('accounts', { providerId: 'credential' })
    expect(mailed().values.method).toBe('A password')
  })

  it('names an added address and points at the profile page', async () => {
    const payload = payloadFor(new Date(Date.now() - DAY_MS).toISOString())
    await sendSignInAddedNotice(payload as never, {
      added: { address: 'second@example.test', kind: 'address' },
      userId: 'member-1',
    })
    // Not a way in until it is made the sign-in address.
    expect(mailed()).toMatchObject({
      kind: 'addressAdded',
      url: 'https://site.test/en/account',
      values: { address: 'second@example.test' },
    })
  })

  it('sends nothing while the account is being set up, or on an update', async () => {
    await create('accounts', { providerId: 'google' }, 60_000)
    expect(sendAuthMessage).not.toHaveBeenCalled()

    const payload = payloadFor(new Date(Date.now() - DAY_MS).toISOString())
    await sendSignInAddedNoticeOnCreate({
      collection: { slug: 'passkeys' } as Args['collection'],
      context: {},
      doc: { id: 'row-1', user: 'member-1' },
      operation: 'update',
      previousDoc: {} as Args['previousDoc'],
      req: { payload } as unknown as Args['req'],
    } as Args)
    expect(sendAuthMessage).not.toHaveBeenCalled()
  })
})
