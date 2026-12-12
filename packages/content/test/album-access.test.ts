import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { accessValuesPassedBeyondPublic } from '../src/collections/albums/access'
import { contentOptionsStore, resolveContentOptions } from '../src/options'

/**
 * Returns a signed-in request whose app has one audience, `choir`, and
 * answers `inAudience` with `answer`.
 */
const buildRequest = (answer: unknown) => {
  const config = { custom: {} } as unknown as Config
  contentOptionsStore.remember(
    config,
    resolveContentOptions({
      access: {
        audiences: () => [{ key: 'choir', label: 'Choir' }],
        inAudience: () => answer as boolean,
      } as never,
    }),
  )
  return { payload: { config }, user: { id: 1 } } as never
}

describe("an album's wall", () => {
  it('is passed by an audience the app answers yes for', () => {
    expect(accessValuesPassedBeyondPublic(buildRequest(true))).toEqual([
      'member',
      'audience:choir',
    ])
  })

  it('refuses an `inAudience` that answers anything but true or false', () => {
    expect(() =>
      accessValuesPassedBeyondPublic(buildRequest(Promise.resolve(true))),
    ).toThrow(
      'content: `inAudience` (choir) must answer true or false at once, not a promise.',
    )
    expect(() => accessValuesPassedBeyondPublic(buildRequest('yes'))).toThrow(
      'content: `inAudience` (choir) must answer true or false at once, not string.',
    )
  })
})
