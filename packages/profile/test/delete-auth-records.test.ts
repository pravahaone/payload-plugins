import { describe, expect, it, vi } from 'vitest'

import { deleteAuthRecords } from '../src/users/hooks/delete-auth-records'

// Without `deleteAuthRecords` no user can be deleted: Payload emits a
// required relationship as NOT NULL with ON DELETE set null, a pairing
// Postgres rejects.
//
// The two collection lists this hook sweeps (`USER_OWNED_AUTH_COLLECTIONS`,
// matched on field `user`; `OWNER_OWNED_COLLECTIONS`, matched on field
// `owner`) are private to that file, so they are reproduced here as plain
// data the tests assert against: this file is intentionally the thing that
// notices if one of those lists is ever trimmed by accident.

const USER_OWNED_AUTH_COLLECTIONS = [
  'accounts',
  'sessions',
  'passkeys',
  'twoFactors',
  'user-journal',
  'user-notes',
]

// `user-emails` is not listed: the registry is an array on `users`,
// cascaded by its own foreign key.
const OWNER_OWNED_COLLECTIONS = ['pending-email-links']

// No other profile relates to the one deleted.
const none = vi.fn().mockResolvedValue({ docs: [] })

describe('deleteAuthRecords', () => {
  it('deletes every USER_OWNED_AUTH_COLLECTIONS row matched on `user`', async () => {
    const del = vi.fn().mockResolvedValue({ docs: [], errors: [] })
    const req = { payload: { delete: del, find: none } }

    await deleteAuthRecords({ id: 'user-1', req } as never)

    for (const collection of USER_OWNED_AUTH_COLLECTIONS) {
      expect(del).toHaveBeenCalledWith(
        expect.objectContaining({
          collection,
          req,
          where: { user: { equals: 'user-1' } },
        }),
      )
    }
  })

  it('deletes every OWNER_OWNED_COLLECTIONS row matched on `owner`', async () => {
    const del = vi.fn().mockResolvedValue({ docs: [], errors: [] })
    const req = { payload: { delete: del, find: none } }

    await deleteAuthRecords({ id: 'user-1', req } as never)

    for (const collection of OWNER_OWNED_COLLECTIONS) {
      expect(del).toHaveBeenCalledWith(
        expect.objectContaining({
          collection,
          req,
          where: { owner: { equals: 'user-1' } },
        }),
      )
    }
  })

  it('⚠️ forwards `req` to every delete call, so the cascade shares the enclosing transaction', async () => {
    const del = vi.fn().mockResolvedValue({ docs: [], errors: [] })
    const req = { payload: { delete: del, find: none }, transactionID: 'txn-1' }

    await deleteAuthRecords({ id: 'user-1', req } as never)

    expect(del).toHaveBeenCalledTimes(
      USER_OWNED_AUTH_COLLECTIONS.length + OWNER_OWNED_COLLECTIONS.length,
    )
    for (const call of del.mock.calls) {
      expect((call[0] as { req: unknown }).req).toBe(req)
    }
  })

  it('is idempotent: a `where` clause matching nothing is a no-op, not an error', async () => {
    const del = vi.fn().mockResolvedValue({ docs: [], errors: [] })
    const req = { payload: { delete: del, find: none } }

    await expect(
      deleteAuthRecords({ id: 'user-with-no-credentials', req } as never),
    ).resolves.toBeUndefined()
  })

  it('stops at the first failing collection rather than continuing past it', async () => {
    const del = vi.fn(async ({ collection }: { collection: string }) => {
      if (collection === 'passkeys') {
        throw new Error('simulated failure deleting passkeys')
      }
      return { docs: [], errors: [] }
    })
    const req = { payload: { delete: del, find: none } }

    await expect(
      deleteAuthRecords({ id: 'user-1', req } as never),
    ).rejects.toThrow('simulated failure deleting passkeys')

    // accounts, sessions, passkeys (throws): twoFactors and everything
    // after, including the OWNER_OWNED pass, never runs.
    expect(del).toHaveBeenCalledTimes(3)
  })
})
