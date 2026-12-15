import { describe, expect, it, vi } from 'vitest'

import type { Config, Payload } from 'payload'

import { profilePlugin } from '../src'

const yes = () => true

describe('a database that opens no transaction', () => {
  it('is said at start, since phone numbers, address claims, relationships, invitations and merges lock rows', async () => {
    const config = await profilePlugin({
      access: {
        eraseUsers: yes,
        manageCredentials: yes,
        manageUserRecords: yes,
        memorializeUsers: yes,
        mergeUsers: yes,
        readUsers: yes,
        reassignUserRecords: yes,
        updateUsers: yes,
        writeUserRecords: yes,
      },
      auth: { baseUrl: 'http://localhost:3000' },
    })({
      collections: [{ slug: 'users', auth: true, fields: [] }],
      globals: [],
    } as unknown as Config)
    const warn = vi.fn()
    await config.onInit?.({
      config,
      db: { beginTransaction: async () => null },
      logger: { error: vi.fn(), info: vi.fn(), warn },
    } as unknown as Payload)
    expect(warn.mock.calls.flat().join(' ')).toMatch(
      /profile: the database adapter opens no transaction/,
    )
  })
})
