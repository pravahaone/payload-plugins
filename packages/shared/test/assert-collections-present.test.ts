import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { assertCollectionsPresent } from '../src/payload/assert-collections-present'

const config = { collections: [{ slug: 'users' }] } as unknown as Config

describe("a plugin's collections in the app", () => {
  it('pass when every one named is there', () => {
    expect(() =>
      assertCollectionsPresent('store', config, { users: 'users' }),
    ).not.toThrow()
  })

  it('stop the start, naming the plugin, the role and the option', () => {
    expect(() =>
      assertCollectionsPresent('store', config, {
        media: 'media',
        users: 'users',
      }),
    ).toThrow(
      'store: no "media" collection for slugMap.media; list the plugin after the one that adds it, or name the app\'s collection there.',
    )
  })
})
