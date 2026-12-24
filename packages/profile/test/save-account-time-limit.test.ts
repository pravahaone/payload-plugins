import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { saveAccount } from '../src/api/account'

// An account's saves go one after another, so a save that never answers
// must give up, or it holds every later save of that tab.

/** A `fetch` whose first call never answers unless its signal aborts. */
const hangOnce = () => {
  let calls = 0
  return vi.fn((_url: unknown, init?: RequestInit) => {
    calls += 1
    if (calls > 1) {
      return Promise.resolve(Response.json({ doc: { id: 1 } }))
    }
    return new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () =>
        reject(init.signal?.reason ?? new Error('aborted')),
      )
    })
  })
}

describe('a save of an account that the server does not answer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // The test's clock does not move the real `AbortSignal.timeout`.
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((milliseconds) => {
      const limit = new AbortController()
      setTimeout(
        () => limit.abort(new DOMException('timed out', 'TimeoutError')),
        milliseconds,
      )
      return limit.signal
    })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('gives up after 30 seconds, and the next save is sent', async () => {
    const fetch = hangOnce()
    vi.stubGlobal('fetch', fetch)

    const first = saveAccount('time-limit', { name: 'A' })
    const outcome = vi.fn()
    first.then(outcome, outcome)
    const second = saveAccount('time-limit', { name: 'B' })

    await vi.advanceTimersByTimeAsync(29_000)
    expect(outcome).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(1)

    await vi.advanceTimersByTimeAsync(2000)
    expect(outcome).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledTimes(2)
    await expect(second).resolves.toEqual({
      ok: true,
      result: { doc: { id: 1 } },
    })
  })
})
