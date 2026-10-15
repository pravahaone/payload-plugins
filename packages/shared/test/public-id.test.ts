import { describe, expect, it, vi } from 'vitest'

import { createStampPublicIdHook, derivePublicId } from '../src/payload'

describe('derivePublicId', () => {
  it('keeps only the last eight octets, upper-cased', () => {
    expect(derivePublicId('0192f3a1-7b2c-7d3e-8f40-a1b2c3d4e5f6')).toBe(
      '8F40A1B2C3D4E5F6',
    )
  })

  it('hashes any other id to the same shape, the same each time', () => {
    for (const id of ['42', '65f1c0ffee0123456789abcd', '0'.repeat(31)]) {
      expect(derivePublicId(id)).toMatch(/^[0-9A-F]{16}$/)
      expect(derivePublicId(id)).toBe(derivePublicId(id))
    }
    expect(derivePublicId('42')).not.toBe(derivePublicId('43'))
  })

  it('refuses an empty id', () => {
    expect(() => derivePublicId('')).toThrow(/empty/)
  })
})

describe('createStampPublicIdHook', () => {
  const ID = '0192f3a1-7b2c-7d3e-8f40-a1b2c3d4e5f6'
  const PUBLIC_ID = '8F40A1B2C3D4E5F6'
  const run = (doc: object, operation: 'create' | 'update') => {
    // A full update would run the collection's hooks and add a version.
    const update = vi.fn()
    const updateOne = vi.fn().mockResolvedValue(null)
    const req = {
      payload: { db: { updateOne }, logger: { info: vi.fn() }, update },
    }
    const answer = createStampPublicIdHook({ collection: 'donations' })({
      doc,
      operation,
      req,
    } as never)
    return { answer, req, update, updateOne }
  }

  it('leaves an update, and a record already stamped, alone', async () => {
    for (const [doc, operation] of [
      [{ id: ID }, 'update'],
      [{ id: ID, publicId: PUBLIC_ID }, 'create'],
    ] as const) {
      const { answer, update, updateOne } = run(doc, operation)
      expect(await answer).toBe(doc)
      expect(update).not.toHaveBeenCalled()
      expect(updateOne).not.toHaveBeenCalled()
    }
  })

  it('stamps the one column on create, running no hook, and answers with the caller’s document', async () => {
    // Populated at the caller's depth.
    const doc = { id: ID, donor: { id: 'donor-1', name: 'A donor' } }
    const { answer, req, update, updateOne } = run(doc, 'create')
    expect(await answer).toEqual({ ...doc, publicId: PUBLIC_ID })
    expect(update).not.toHaveBeenCalled()
    expect(updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'donations',
        data: { publicId: PUBLIC_ID },
        id: ID,
        req,
      }),
    )
  })
})
