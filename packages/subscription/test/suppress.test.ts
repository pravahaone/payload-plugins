import { beforeEach, describe, expect, it, vi } from 'vitest'

import { clearSoftSuppression, suppressAddress } from '../src/lib/suppress'

// Suppression is the do-not-mail list, so the rules below are the difference
// between honoring an opt-out and mailing someone who reported us as spam.
// The one that is easy to get half right is the asymmetry: never downgrade a
// reason, but do upgrade one.

const makePayload = (existing: unknown[] = []) => {
  const create = vi.fn().mockResolvedValue({ id: 1 })
  const update = vi.fn().mockResolvedValue({ id: 1 })
  const del = vi.fn().mockResolvedValue({ id: 1 })
  const findOne = vi.fn().mockResolvedValue(existing[0] ?? null)

  return {
    payload: {
      create,
      delete: del,
      findOne,
      logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
      update,
    } as never,
    create,
    del,
    findOne,
    update,
  }
}

beforeEach(() => {
  vi.restoreAllMocks()
})

describe('suppressAddress', () => {
  it('creates a row when the address is not suppressed', async () => {
    const { payload, create } = makePayload([])

    await expect(
      suppressAddress({
        email: 'a@example.com',
        payload,
        reason: 'unsubscribed',
      }),
    ).resolves.toBe('created')

    expect(create).toHaveBeenCalledOnce()
    expect(create.mock.calls[0]![0].data).toMatchObject({
      email: 'a@example.com',
      reason: 'unsubscribed',
    })
  })

  it('lowercases and trims before writing', async () => {
    // The unique index is on the stored value, so "Alice@Example.com" would
    // otherwise become a SECOND row - and a lookup elsewhere could then miss a
    // suppression that exists, which is the failure that actually sends mail.
    const { payload, create, findOne } = makePayload([])

    await suppressAddress({
      email: '  Alice@Example.COM ',
      payload,
      reason: 'bounced',
    })

    expect(findOne.mock.calls[0]![0].where.email.equals).toBe(
      'alice@example.com',
    )
    expect(create.mock.calls[0]![0].data.email).toBe('alice@example.com')
  })

  it('UPGRADES a soft reason to a hard one', async () => {
    // The bug in the code this replaced: it created a row when none existed and
    // otherwise did nothing. "They opted out" and "the address is dead" differ
    // in whether a fresh opt-in may override, so only the harder fact is right.
    const { payload, update } = makePayload([
      { id: 9, email: 'a@example.com', reason: 'unsubscribed' },
    ])

    await expect(
      suppressAddress({ email: 'a@example.com', payload, reason: 'bounced' }),
    ).resolves.toBe('upgraded')

    expect(update.mock.calls[0]![0].data.reason).toBe('bounced')
  })

  it('NEVER downgrades a hard reason to a soft one', async () => {
    // Overwriting `complained` with `unsubscribed` would let a later form
    // submission re-enable mailing someone who reported us as spam.
    const { payload, update } = makePayload([
      { id: 9, email: 'a@example.com', reason: 'complained' },
    ])

    await expect(
      suppressAddress({
        email: 'a@example.com',
        payload,
        reason: 'unsubscribed',
      }),
    ).resolves.toBe('unchanged')

    expect(update).not.toHaveBeenCalled()
  })

  it('does not rewrite one hard reason as another', async () => {
    // The first fact recorded is the one that explains why; replacing
    // `bounced` with `complained` loses history without adding anything.
    const { payload, update } = makePayload([
      { id: 9, email: 'a@example.com', reason: 'bounced' },
    ])

    await expect(
      suppressAddress({
        email: 'a@example.com',
        payload,
        reason: 'complained',
      }),
    ).resolves.toBe('unchanged')

    expect(update).not.toHaveBeenCalled()
  })

  it('treats a losing concurrent insert as success, not an error', async () => {
    // Resend's retry schedule makes duplicate webhook delivery likely rather
    // than theoretical, and `email` is unique - so the second writer throws.
    // The row exists either way, which is the outcome we wanted. Throwing here
    // would make Resend retry into the same race.
    const { payload, create } = makePayload([])
    create.mockRejectedValueOnce(new Error('duplicate key'))

    await expect(
      suppressAddress({ email: 'a@example.com', payload, reason: 'bounced' }),
    ).resolves.toBe('unchanged')
  })

  it('ignores an empty address', async () => {
    const { payload, create, findOne } = makePayload([])

    await expect(
      suppressAddress({ email: '   ', payload, reason: 'manual' }),
    ).resolves.toBe('unchanged')

    expect(findOne).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })
})

describe('clearSoftSuppression', () => {
  it('deletes a soft suppression so a fresh opt-in can be mailed', async () => {
    // Without this, re-subscribing silently did nothing: the person confirmed,
    // got a `subscribed` row, and the send job skipped them for a suppression
    // nobody had cleared. No error anywhere.
    const { payload, del } = makePayload([
      { id: 9, email: 'a@example.com', reason: 'unsubscribed' },
    ])

    await expect(
      clearSoftSuppression({ email: 'a@example.com', payload }),
    ).resolves.toBe(true)

    expect(del.mock.calls[0]![0].id).toBe(9)
  })

  it('leaves a HARD suppression alone', async () => {
    // A bounce or complaint is not the person changing their mind, so only a
    // staff member deleting the row should undo it.
    for (const reason of ['bounced', 'complained', 'erased', 'manual']) {
      const { payload, del } = makePayload([
        { id: 9, email: 'a@example.com', reason },
      ])

      await expect(
        clearSoftSuppression({ email: 'a@example.com', payload }),
      ).resolves.toBe(false)

      expect(del).not.toHaveBeenCalled()
    }
  })

  it('is a no-op when nothing is suppressed', async () => {
    const { payload, del } = makePayload([])

    await expect(
      clearSoftSuppression({ email: 'a@example.com', payload }),
    ).resolves.toBe(false)

    expect(del).not.toHaveBeenCalled()
  })
})
