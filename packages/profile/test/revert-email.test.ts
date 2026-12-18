import { beforeEach, describe, expect, it, vi } from 'vitest'

import { hashToken } from '@pravahaone/shared/payload'

import { getResetMailKind } from '../src/account/email-change-revert'
import { revertEmailEndpoint } from '../src/users/endpoints/revert-email'
import { getAnswer } from './answer'

// The stand-in Payload keeps no transaction and locks no row; that the
// writes take one is the integration suite's to show.
vi.mock('@pravahaone/shared/payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pravahaone/shared/payload')>()),
  lockRow: async () => undefined,
  withTransaction: (_req: unknown, work: () => Promise<unknown>) => work(),
}))

// The undo link is for "this was not me": redeeming it leaves whoever made
// the change no way back in.

const DAY_MS = 24 * 60 * 60 * 1000
const REVERT_TTL_MS = 14 * DAY_MS
const changedAt = Date.now() - DAY_MS
const at = (offset: number) => new Date(changedAt + offset)
const expiry = (armedAt: number) =>
  new Date(armedAt + REVERT_TTL_MS).toISOString()

const internalAdapter = {
  deleteAccount: vi.fn(),
  deleteUserSessions: vi.fn(),
  findAccounts: vi.fn(),
}
const adapter = {
  delete: vi.fn(),
  deleteMany: vi.fn(),
  findMany: vi.fn(),
}
const requestPasswordReset = vi.fn()

vi.mock('../src/auth/instance', () => ({
  getAuth: () => ({
    $context: Promise.resolve({ adapter, internalAdapter }),
    api: { requestPasswordReset },
  }),
}))

const makeReq = () => {
  const owner = {
    id: 'member-1',
    // Whoever changed the address also asked to close the account.
    deletionTokenHash: hashToken('close-token'),
    deletionTokenExpiresAt: new Date(Date.now() + DAY_MS).toISOString(),
    email: 'taker@example.test',
    emails: [
      {
        address: 'old@example.test',
        isPrimary: false,
        revertTokenHash: hashToken('undo-token'),
        revertTokenExpiresAt: expiry(changedAt),
      },
      // A second change after the first: its own undo link was armed later.
      {
        address: 'between@example.test',
        isPrimary: false,
        revertTokenHash: hashToken('later-token'),
        revertTokenExpiresAt: expiry(changedAt + 1000),
      },
      {
        address: 'taker@example.test',
        isPrimary: true,
        linkedAccountId: 'google-through-taker',
      },
      // Nothing dates a row, so one confirmed since the change looks like this.
      {
        address: 'second@example.test',
        isPrimary: false,
        linkedAccountId: 'apple-through-second',
      },
    ],
  }

  const payload = {
    config: {
      localization: { defaultLocale: 'en', localeCodes: ['en'] },
      serverURL: 'https://site.test',
    },
    create: vi.fn().mockResolvedValue({}),
    delete: vi.fn().mockResolvedValue({ docs: [], errors: [] }),
    findOne: vi.fn().mockResolvedValue(owner),
    logger: { error: vi.fn() },
    update: vi.fn().mockResolvedValue({}),
  }

  return {
    payload,
    req: { context: {}, data: { token: 'undo-token' }, payload },
  }
}

const call = (req: unknown) =>
  getAnswer(revertEmailEndpoint.handler(req as never))

describe('POST /api/users/revert-email', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    internalAdapter.findAccounts.mockResolvedValue([
      { id: 'password', providerId: 'credential', createdAt: at(-90 * DAY_MS) },
      { id: 'google-own', providerId: 'google', createdAt: at(-30 * DAY_MS) },
      { id: 'google-since', providerId: 'google', createdAt: at(60_000) },
      {
        id: 'google-through-taker',
        providerId: 'google',
        createdAt: at(-60_000),
      },
      {
        id: 'apple-through-second',
        providerId: 'apple',
        createdAt: at(-30 * DAY_MS),
      },
    ])
    adapter.findMany.mockResolvedValue([
      { id: 'passkey-own', createdAt: at(-30 * DAY_MS) },
      { id: 'passkey-since', createdAt: at(0) },
    ])
  })

  it('turns two-step off where no passkey older than the change is left', async () => {
    adapter.findMany.mockResolvedValue([
      { id: 'passkey-since', createdAt: at(0) },
    ])
    const { payload, req } = makeReq()

    expect((await call(req)).status).toBe(200)
    expect(payload.update.mock.lastCall?.[0]).toMatchObject({
      data: { twoFactorEnabled: false },
    })
  })

  it('restores the old address and leaves whoever changed it no way back in', async () => {
    const { payload, req } = makeReq()
    let kindOfUndoReset: string | undefined
    requestPasswordReset.mockImplementationOnce(async () => {
      kindOfUndoReset = getResetMailKind('member-1')
    })

    const response = await call(req)

    expect(response.status).toBe(200)

    // A closure asked for before the undo can no longer be confirmed.
    expect(payload.update).toHaveBeenCalledTimes(2)
    expect(payload.update.mock.calls[0]?.[0]).toMatchObject({
      collection: 'users',
      data: {
        deletionRequestedAt: null,
        deletionTokenHash: null,
        deletionTokenExpiresAt: null,
      },
      id: 'member-1',
    })

    // The old address is primary and the account's only address. An older
    // passkey is left, so two-step stays on.
    expect(payload.update).toHaveBeenLastCalledWith(
      expect.objectContaining({
        collection: 'users',
        data: {
          email: 'old@example.test',
          emailVerified: true,
          twoFactorEnabled: true,
          emails: [
            {
              address: 'old@example.test',
              isPrimary: true,
              revertTokenHash: null,
              revertTokenExpiresAt: null,
            },
          ],
        },
        id: 'member-1',
      }),
    )

    // Every session ends.
    expect(internalAdapter.deleteUserSessions).toHaveBeenCalledWith('member-1')

    // The password goes, with each provider link made since the change or
    // through an address that leaves; an older link stays.
    expect(
      internalAdapter.deleteAccount.mock.calls.map(([id]) => id).sort(),
    ).toEqual([
      'apple-through-second',
      'google-since',
      'google-through-taker',
      'password',
    ])

    // So does a passkey made since the change, and no older one.
    expect(adapter.delete.mock.calls).toEqual([
      [{ model: 'passkey', where: [{ field: 'id', value: 'passkey-since' }] }],
    ])

    // A reset asked for before the undo is void, and a link not yet
    // confirmed adds nothing later.
    // Two-factor goes whatever its date: its secret and backup codes can be
    // read again with the password, which whoever made the change knew.
    expect(adapter.deleteMany).toHaveBeenCalledWith({
      model: 'twoFactor',
      where: [{ field: 'userId', value: 'member-1' }],
    })
    expect(adapter.deleteMany).toHaveBeenCalledWith({
      model: 'verification',
      where: [{ field: 'value', value: 'member-1' }],
    })
    expect(payload.delete).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'pending-email-links',
        where: { owner: { equals: 'member-1' } },
      }),
    )

    // The new password is set through the restored address, by a mail that
    // says why; a later reset is the ordinary one.
    expect(kindOfUndoReset).toBe('resetAfterUndo')
    expect(getResetMailKind('member-1')).toBe('resetPassword')
    expect(requestPasswordReset).toHaveBeenCalledWith({
      body: {
        email: 'old@example.test',
        redirectTo: 'https://site.test/en/login/reset-password',
      },
    })

    expect(payload.create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'user-journal',
        data: expect.objectContaining({
          detail: expect.stringContaining(
            'Removed every other address, which can be added again: ' +
              'between@example.test, taker@example.test, second@example.test.',
          ),
          event: 'email-changed',
          user: 'member-1',
        }),
      }),
    )
  })

  it('keeps the link usable when a step before the swap fails', async () => {
    const { payload, req } = makeReq()
    internalAdapter.deleteUserSessions.mockRejectedValueOnce(new Error('down'))

    await expect(call(req)).rejects.toThrow('down')

    expect(payload.update).not.toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ email: 'old@example.test' }),
      }),
    )
  })
})
