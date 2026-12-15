import { beforeEach, describe, expect, it, vi } from 'vitest'

import { removeEmailEndpoint } from '../src/users/endpoints/remove-email'
import { getAnswer } from './answer'

// The stand-in Payload keeps no transaction and locks no row; that the
// writes take one is the integration suite's to show.
vi.mock('@pravahaone/shared/payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pravahaone/shared/payload')>()),
  lockRow: async () => undefined,
  withTransaction: (_req: unknown, work: () => Promise<unknown>) => work(),
}))

// Removing an address deletes its row, and an email change's undo link
// lives on the row of the address it was mailed to. An address is a way in,
// so removing one takes a recent sign-in, and the provider sign-in that
// uses it goes with it unless that is the account's only connection.

const DAY_MS = 24 * 60 * 60 * 1000
const MINUTE_MS = 60 * 1000

const getSession = vi.fn()
const findAccounts = vi.fn()
const deleteAccount = vi.fn()

vi.mock('../src/auth/instance', () => ({
  getAuth: () => ({
    $context: Promise.resolve({
      internalAdapter: {
        deleteAccount,
        findAccounts,
        findCredentialAccount: async () => null,
      },
      sessionConfig: { freshAge: 600 },
    }),
    api: { getSession },
  }),
}))

const signedIn = (minutesAgo: number) =>
  getSession.mockResolvedValue({
    session: { createdAt: new Date(Date.now() - minutesAgo * MINUTE_MS) },
  })

const makeReq = (
  revertTokenExpiresAt: string,
  tag: { linkedAccountId?: string; provider?: string } = {},
) => {
  const emails = [
    { address: 'new@example.test', isPrimary: true },
    {
      address: 'old@example.test',
      isPrimary: false,
      revertTokenExpiresAt,
      ...tag,
    },
  ]

  const payload = {
    create: vi.fn().mockResolvedValue({}),
    findOne: vi.fn().mockResolvedValue({ emails }),
    logger: { error: vi.fn() },
    update: vi.fn().mockResolvedValue({}),
  }

  const req = {
    data: { address: 'old@example.test' },
    headers: new Headers(),
    payload,
    user: { id: 'member-1' },
  }

  return { payload, req }
}

const call = (req: unknown) =>
  getAnswer(removeEmailEndpoint.handler(req as never))

describe('POST /api/users/remove-email', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })
  it('keeps an address whose undo link still works', async () => {
    const { payload, req } = makeReq(
      new Date(Date.now() + DAY_MS).toISOString(),
    )

    const response = await call(req)

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      errors: [
        { data: { refusal: { key: 'profile.refusals.undoLinkEmailStays' } } },
      ],
    })
    expect(payload.update).not.toHaveBeenCalled()
  })

  it('asks for a new sign-in when the last one is more than ten minutes old, and removes nothing', async () => {
    signedIn(11)
    const { payload, req } = makeReq(
      new Date(Date.now() - DAY_MS).toISOString(),
    )

    const response = await call(req)

    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({
      errors: [{ data: { refusal: { key: 'profile.refusals.signInAgain' } } }],
    })
    expect(payload.update).not.toHaveBeenCalled()
  })

  it('removes an address whose undo link has expired, for a member who signed in just now', async () => {
    signedIn(1)
    const { payload, req } = makeReq(
      new Date(Date.now() - DAY_MS).toISOString(),
    )

    const response = await call(req)

    expect(response.status).toBe(200)
    expect(payload.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { emails: [{ address: 'new@example.test', isPrimary: true }] },
      }),
    )
    // No provider link on the row: nothing is looked up or disconnected.
    expect(findAccounts).not.toHaveBeenCalled()
    expect(deleteAccount).not.toHaveBeenCalled()
  })

  const google = { linkedAccountId: 'google-1', provider: 'google' }
  const expired = () => new Date(Date.now() - DAY_MS).toISOString()

  it('disconnects the provider sign-in that uses the address, before the address goes', async () => {
    signedIn(1)
    findAccounts.mockResolvedValue([
      { id: 'password-1', providerId: 'credential' },
      { id: 'google-1', providerId: 'google' },
    ])
    const { payload, req } = makeReq(expired(), google)

    const response = await call(req)

    expect(response.status).toBe(200)
    expect(deleteAccount.mock.calls).toEqual([['google-1']])
    expect(payload.update).toHaveBeenCalledTimes(1)
    expect(deleteAccount.mock.invocationCallOrder[0]).toBeLessThan(
      payload.update.mock.invocationCallOrder[0]!,
    )
    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          detail: expect.stringContaining(
            'the Google sign-in that used it was disconnected',
          ),
        }),
      }),
    )
  })

  it('keeps the address while the provider is the account’s only connection, and says so', async () => {
    signedIn(1)
    findAccounts.mockResolvedValue([{ id: 'google-1', providerId: 'google' }])
    const { payload, req } = makeReq(expired(), google)

    const response = await call(req)

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      errors: [
        {
          data: {
            refusal: {
              key: 'profile.refusals.onlySignInUsesEmail',
              values: { provider: 'Google' },
            },
          },
        },
      ],
    })
    expect(deleteAccount).not.toHaveBeenCalled()
    expect(payload.update).not.toHaveBeenCalled()
  })

  it('disconnects nothing while the sign-in is too old, and nothing for a provider link that is already gone', async () => {
    signedIn(30)
    findAccounts.mockResolvedValue([
      { id: 'password-1', providerId: 'credential' },
      { id: 'google-1', providerId: 'google' },
    ])
    const stale = makeReq(expired(), google)

    expect((await call(stale.req)).status).toBe(403)
    expect(deleteAccount).not.toHaveBeenCalled()

    signedIn(1)
    findAccounts.mockResolvedValue([
      { id: 'password-1', providerId: 'credential' },
    ])
    const untied = makeReq(expired(), google)

    expect((await call(untied.req)).status).toBe(200)
    expect(deleteAccount).not.toHaveBeenCalled()
    expect(untied.payload.update).toHaveBeenCalledTimes(1)
  })
})
