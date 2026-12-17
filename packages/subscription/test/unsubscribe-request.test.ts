import { afterEach, describe, expect, it, vi } from 'vitest'

import { unsubscribe } from '../src/api/subscriptions'

/**
 * The endpoint answers 200 for every token, so any other answer means the
 * request never reached it: the request throws, and the page says the
 * reader is still subscribed.
 */

afterEach(() => {
  vi.unstubAllGlobals()
})

const answering = (status: number) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status })),
  )

describe('unsubscribe()', () => {
  it('resolves when the endpoint answers', async () => {
    answering(200)
    await expect(unsubscribe({ token: 'a-token' })).resolves.toBeUndefined()
  })

  it('throws when something else answers in its place', async () => {
    answering(503)
    await expect(unsubscribe({ token: 'a-token' })).rejects.toThrow()
  })
})
