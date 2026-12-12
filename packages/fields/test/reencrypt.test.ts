import { describe, expect, it, vi } from 'vitest'

import { encryptedField, reencryptFields } from '../src/encrypted'

const NEW = 'n'.repeat(32)
const OLD = 'o'.repeat(32)

/** A Payload whose envelope names its key, and one collection of two rows. */
const payloadWith = (rows: Record<string, unknown>[]) => {
  const field = encryptedField(
    { name: 'secret', type: 'text' },
    { keys: () => [NEW, OLD] },
  )
  // Writes as the adapter's atomic update does: only where the row still
  // holds what the `where` names.
  const updateOne = vi.fn(
    async ({
      data,
      id,
      where,
    }: {
      data: Record<string, unknown>
      id?: unknown
      where?: { and: Record<string, { equals: unknown }>[] }
    }) => {
      const conditions = where?.and ?? [{ id: { equals: id } }]
      const row = rows.find((candidate) =>
        conditions.every((condition) =>
          Object.entries(condition).every(
            ([name, { equals }]) => candidate[name] === equals,
          ),
        ),
      )
      if (!row) return null
      Object.assign(row, data)
      return row
    },
  )
  const payload = {
    collections: {
      things: {
        config: {
          flattenedFields: [field, { name: 'title', type: 'text' }],
          slug: 'things',
        },
      },
    },
    db: {
      find: vi.fn(async () => ({ docs: rows.map((row) => ({ ...row })) })),
      updateOne,
    },
    decrypt: (value: string, { secret }: { secret: string }) => {
      const [, key, plain] = value.split(':')
      if (key !== secret) throw new Error('not this key')
      return plain
    },
    encrypt: (value: string, { secret }: { secret: string }) =>
      `v1:${secret}:${value}`,
  }
  return { payload, updateOne }
}

describe('reencryptFields', () => {
  it('writes each value under the first key and leaves one no key opens', async () => {
    const { payload, updateOne } = payloadWith([
      { id: 1, secret: `v1:${OLD}:a` },
      { id: 2, secret: 'v1:lost:b' },
      { id: 3, secret: null },
    ])
    expect(await reencryptFields(payload as never)).toEqual({
      unopened: 1,
      written: 1,
    })
    expect(updateOne).toHaveBeenCalledTimes(1)
    expect(updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'things',
        // Padded to a block: `a` and its NUL characters.
        data: { secret: expect.stringMatching(new RegExp(`^v1:${NEW}:a\0*$`)) },
      }),
    )
  })

  it('leaves a value already under the first key', async () => {
    const { payload, updateOne } = payloadWith([
      { id: 1, secret: `v1:${NEW}:a` },
    ])
    expect(await reencryptFields(payload as never)).toEqual({
      unopened: 0,
      written: 0,
    })
    expect(updateOne).not.toHaveBeenCalled()
  })

  it('leaves a value changed after it was read as it was changed', async () => {
    const rows: Record<string, unknown>[] = [{ id: 1, secret: `v1:${OLD}:a` }]
    const { payload } = payloadWith(rows)
    const find = payload.db.find
    payload.db.find = vi.fn(async () => {
      const read = await find()
      // A member saves a new value under the first key meanwhile.
      rows[0]!.secret = `v1:${NEW}:b`
      return read
    })
    expect(await reencryptFields(payload as never)).toEqual({
      unopened: 0,
      written: 0,
    })
    expect(rows[0]!.secret).toBe(`v1:${NEW}:b`)
  })
})
