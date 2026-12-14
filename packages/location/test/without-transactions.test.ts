import { describe, expect, it, vi } from 'vitest'

import type { Config, Payload } from 'payload'

import { locationPlugin } from '../src'

describe('a database that opens no transaction', () => {
  it('is said at start, since marking the main location locks a row', async () => {
    const config = await locationPlugin({
      access: {
        manageActivities: () => true,
        manageLegalEntities: () => true,
        manageLocations: () => true,
        updateTimeZones: () => true,
      },
      crypto: { encryptionKeys: ['test-only-field-encryption-key-00001'] },
    })({ collections: [], globals: [] } as unknown as Config)
    const warn = vi.fn()
    await config.onInit?.({
      db: { beginTransaction: async () => null },
      logger: { warn },
    } as unknown as Payload)
    expect(warn.mock.calls.flat().join(' ')).toMatch(
      /location: the database adapter opens no transaction/,
    )
  })
})
