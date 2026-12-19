import { describe, expect, it, vi } from 'vitest'

import type { Config, Payload } from 'payload'

import { translatePlugin } from '../src'

describe('a database that opens no transaction', () => {
  it('is said at start, since a translation job locks its document', async () => {
    const config = await translatePlugin({})({
      collections: [],
      globals: [],
    } as unknown as Config)
    const warn = vi.fn()
    await config.onInit?.({
      config: {},
      db: { beginTransaction: async () => null },
      logger: { warn },
    } as unknown as Payload)
    expect(warn.mock.calls.flat().join(' ')).toMatch(
      /translate: the database adapter opens no transaction/,
    )
  })
})
