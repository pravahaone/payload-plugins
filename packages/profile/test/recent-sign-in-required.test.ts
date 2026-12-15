import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'

import {
  requireRecentSignIn,
  RecentSignInRequired,
} from '../src/api/recent-sign-in-required'
import { isRecentSignInRefusal } from '../src/client/react/sign-in-again'

// A change refused for want of a recent sign-in is caught once, where every
// form's request ends up, so one dialog answers it and no form handles it.

const refusedWith = (key: string) =>
  Promise.resolve({
    ok: false as const,
    refused: { refusal: { key } } as never,
  })

/** Runs one mutation as a form would, and says how often the catch fired. */
const caught = async (
  mutationFn: () => Promise<unknown>,
  meta?: Record<string, unknown>,
) => {
  const queryClient = new QueryClient()
  const cache = queryClient.getMutationCache()
  let times = 0
  cache.subscribe((event) => {
    if (isRecentSignInRefusal(event)) times += 1
  })
  await cache
    .build(queryClient, { meta, mutationFn })
    .execute(undefined)
    .catch(() => {})
  return times
}

describe('a request the server holds to a recent sign-in', () => {
  it('throws the one refusal every form leaves to the dialog, with no sentence of its own', async () => {
    const thrown = await requireRecentSignIn(
      refusedWith('profile.refusals.signInAgain'),
    ).catch((error: unknown) => error)

    expect(thrown).toBeInstanceOf(RecentSignInRequired)
    expect((thrown as RecentSignInRequired).message).toBe('')
  })

  it('hands back any other outcome for the form to word', async () => {
    const other = await requireRecentSignIn(
      refusedWith('profile.refusals.notYourEmail'),
    )
    expect(other.ok).toBe(false)

    const done = await requireRecentSignIn(
      Promise.resolve({ ok: true as const, result: undefined }),
    )
    expect(done.ok).toBe(true)
  })
})

describe('the catch for a change refused for want of a recent sign-in', () => {
  it('fires once for a request of the account’s own, whichever form made it', async () => {
    expect(
      await caught(() =>
        requireRecentSignIn(refusedWith('profile.refusals.signInAgain')),
      ),
    ).toBe(1)
  })

  it('fires once for the sign-in library’s own refusal', async () => {
    expect(
      await caught(() =>
        Promise.reject({ error: { code: 'SESSION_NOT_FRESH' }, status: 403 }),
      ),
    ).toBe(1)
  })

  it('leaves a card that shows its own prompt alone, and every other failure', async () => {
    expect(
      await caught(
        () => Promise.reject({ error: { code: 'SESSION_NOT_FRESH' } }),
        { errorPresentation: 'inline' },
      ),
    ).toBe(0)
    expect(
      await caught(() =>
        Promise.reject({ error: { code: 'INVALID_PASSWORD' } }),
      ),
    ).toBe(0)
    expect(
      await caught(() =>
        requireRecentSignIn(refusedWith('profile.refusals.notYourEmail')),
      ),
    ).toBe(0)
  })
})
