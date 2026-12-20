import { afterEach, describe, expect, it, vi } from 'vitest'

import { saveAccount } from '../src/api/account'

/** A fetch whose answers the test gives, one by one, in the order asked. */
const heldFetch = () => {
  const sent: { body: string; answer: () => void }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url: string, init: { body: string }) =>
        new Promise((resolve) => {
          sent.push({
            answer: () => resolve(Response.json({ doc: {} })),
            body: init.body,
          })
        }),
    ),
  )
  return sent
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

afterEach(() => vi.unstubAllGlobals())

describe('saveAccount', () => {
  it('sends an account’s second save when its first has answered', async () => {
    const sent = heldFetch()
    const first = saveAccount(7, { deviceTimezone: 'America/Chicago' })
    const second = saveAccount(7, { preferredLocale: 'es' })
    await settle()
    expect(sent.map(({ body }) => body)).toEqual([
      JSON.stringify({ deviceTimezone: 'America/Chicago' }),
    ])

    sent[0]!.answer()
    expect((await first).ok).toBe(true)
    await settle()
    expect(sent).toHaveLength(2)
    expect(sent[1]!.body).toBe(JSON.stringify({ preferredLocale: 'es' }))
    sent[1]!.answer()
    expect((await second).ok).toBe(true)
  })

  it('sends the next save when the one before it failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce(Response.json({ doc: {} })),
    )
    const first = saveAccount(8, { name: 'A' })
    const second = saveAccount(8, { name: 'B' })
    await expect(first).rejects.toThrow('Failed to fetch')
    expect((await second).ok).toBe(true)
  })

  it('does not hold one account’s save for another’s', async () => {
    const sent = heldFetch()
    void saveAccount(9, { name: 'A' })
    void saveAccount(10, { name: 'B' })
    await settle()
    expect(sent).toHaveLength(2)
  })
})
