import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import { requireCollections } from '../src/payload/require-collections'

const config = { collections: [{ slug: 'users' }] } as unknown as Config

describe("a plugin's collections in the app", () => {
  it('pass when every one named is there', () => {
    expect(() =>
      requireCollections('store', config, { users: 'users' }),
    ).not.toThrow()
  })

  it('stop the start, naming the plugin, the role and the option', () => {
    expect(() =>
      requireCollections('store', config, { media: 'media', users: 'users' }),
    ).toThrow(
      'store: no "media" collection for slugs.media; list the plugin after the one that adds it, or name the app\'s collection there.',
    )
  })
})
