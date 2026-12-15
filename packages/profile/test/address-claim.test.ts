import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { releaseExpiredAddressClaim } from '../src/account/address-claim'
import {
  buildErasureTombstone,
  buildReclaimTombstone,
} from '../src/account/tombstones'
import { payloadWith } from './options'

// This is the fix for the address-lockout trap: "I lost my work account and I
// cannot change my email to my personal gmail, because I deleted that gmail
// account here in the past."
//
// The mechanism is easy to break by accident, because the row it operates on is
// INVISIBLE to every default Payload query - `trash: false` is the default
// everywhere. Forget `trash: true` on either call and this function silently
// does nothing, which is exactly the bug it exists to prevent.

/** The window as the site passes it. */
let recovery = { recovery: { windowDays: 30 } }
const useWindow = (windowDays: number) => {
  recovery = { recovery: { windowDays } }
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()

const makePayload = (docs: unknown[]) => {
  const findOne = vi.fn().mockResolvedValue(docs[0] ?? null)
  const update = vi.fn().mockResolvedValue({})

  return {
    payload: {
      ...payloadWith(recovery),
      findOne,
      logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
      update,
    } as never,
    findOne,
    update,
  }
}

beforeEach(() => {
  useWindow(30)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('tombstone formats', () => {
  it('erasure tombstone carries NO identifying information', () => {
    // Retaining the address in the email column is exactly the personal data an
    // Article 17 erasure removes, so the readable form would defeat the
    // erasure it is part of.
    const tombstone = buildErasureTombstone(42)

    expect(tombstone).toBe('deleted-42@deleted.invalid')
    expect(tombstone).not.toContain('example')
  })

  it('reclaim tombstone keeps the original readable, in the LOCAL part', () => {
    // Support needs to answer "what happened to id1@acme.com?" months later.
    // The original goes in the local part because `id1@example.com-reclaimed-42`
    // would make the DOMAIN `example.com-reclaimed-42`, which Payload's email
    // field would likely reject - and a tombstone that fails validation cannot
    // be written at all.
    const tombstone = buildReclaimTombstone(42, 'id1@acme.com')

    expect(tombstone).toBe('reclaimed-42-id1-at-acme.com@deleted.invalid')
    expect(tombstone.split('@')).toHaveLength(2)
    expect(tombstone.endsWith('@deleted.invalid')).toBe(true)
  })

  it('both tombstones use a domain that can never resolve', () => {
    // `.invalid` is reserved by RFC 2606 precisely so it can never be a real
    // mailbox, which is what makes it safe to write into a unique column.
    expect(buildErasureTombstone(1).endsWith('.invalid')).toBe(true)
    expect(buildReclaimTombstone(1, 'a@b.com').endsWith('.invalid')).toBe(true)
  })
})

describe('releaseExpiredAddressClaim', () => {
  it('⚠️ looks INSIDE the trash - without which it always no-ops', () => {
    const { payload, findOne } = makePayload([])

    return releaseExpiredAddressClaim({ email: 'a@example.com', payload }).then(
      () => {
        expect(findOne.mock.calls[0]![0].trash).toBe(true)
      },
    )
  })

  it('releases a closed account once the window has passed', async () => {
    const { payload, update } = makePayload([
      { id: 7, deletedAt: daysAgo(31), email: 'a@example.com' },
    ])

    await expect(
      releaseExpiredAddressClaim({ email: 'a@example.com', payload }),
    ).resolves.toBe(true)

    expect(update.mock.calls[0]![0].data.email).toBe(
      'reclaimed-7-a-at-example.com@deleted.invalid',
    )
    // Required, or the update cannot reach the trashed row it just found.
    expect(update.mock.calls[0]![0].trash).toBe(true)
  })

  it('HOLDS the address while the window is still open', async () => {
    // The window is the "I made a mistake, restore me" case.
    const { payload, update } = makePayload([
      { id: 7, deletedAt: daysAgo(3), email: 'a@example.com' },
    ])

    await expect(
      releaseExpiredAddressClaim({ email: 'a@example.com', payload }),
    ).resolves.toBe(false)

    expect(update).not.toHaveBeenCalled()
  })

  it('releases an ERASED account immediately, ignoring the window', async () => {
    // Holding the address would be retention, not erasure. It survives in
    // `suppressions`, which is what honors the objection.
    const { payload, update } = makePayload([
      {
        id: 7,
        deletedAt: daysAgo(1),
        erasedAt: daysAgo(1),
        email: 'a@example.com',
      },
    ])

    await expect(
      releaseExpiredAddressClaim({ email: 'a@example.com', payload }),
    ).resolves.toBe(true)

    expect(update.mock.calls[0]![0].data.email).toBe(
      'deleted-7@deleted.invalid',
    )
  })

  it('never touches a LIVE account', async () => {
    // A live account's address is not ours to release - the caller's own
    // uniqueness error is the correct outcome.
    const { payload, update } = makePayload([{ id: 7, email: 'a@example.com' }])

    await expect(
      releaseExpiredAddressClaim({ email: 'a@example.com', payload }),
    ).resolves.toBe(false)

    expect(update).not.toHaveBeenCalled()
  })

  it('respects a configured window', async () => {
    useWindow(0)

    const { payload } = makePayload([
      { id: 7, deletedAt: daysAgo(0), email: 'a@example.com' },
    ])

    await expect(
      releaseExpiredAddressClaim({ email: 'a@example.com', payload }),
    ).resolves.toBe(true)
  })

  it('falls back to 30 days on a window that is not a number', async () => {
    useWindow(Number.NaN)

    const { payload } = makePayload([
      { id: 7, deletedAt: daysAgo(10), email: 'a@example.com' },
    ])

    // 10 days in, so still held under the 30-day default.
    await expect(
      releaseExpiredAddressClaim({ email: 'a@example.com', payload }),
    ).resolves.toBe(false)
  })

  it('normalizes the address before looking it up', async () => {
    const { payload, findOne } = makePayload([])

    await releaseExpiredAddressClaim({ email: ' A@Example.COM ', payload })

    expect(findOne.mock.calls[0]![0].where.email.equals).toBe('a@example.com')
  })
})
