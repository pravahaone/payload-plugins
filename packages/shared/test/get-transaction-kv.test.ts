import { describe, expect, it, vi } from 'vitest'

import { DatabaseKVAdapter, type PayloadRequest } from 'payload'

import { getTransactionKv } from '../src/payload'

describe("the key-value store as a request's transaction sees it", () => {
  it("reads and writes Payload's database store with the request, on its connection", async () => {
    const db = {
      findOne: vi.fn(async () => ({ data: { at: 1 }, key: 'k' })),
      upsert: vi.fn(async () => ({})),
    }
    const payload = { db } as never
    const req = {
      payload: { db, kv: new DatabaseKVAdapter(payload, 'payload-kv') },
    } as unknown as PayloadRequest
    const store = getTransactionKv(req)
    expect(await store.get('k')).toEqual({ at: 1 })
    await store.set('k', { at: 2 })
    expect(db.findOne).toHaveBeenCalledWith(
      expect.objectContaining({ collection: 'payload-kv', req }),
    )
    expect(db.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'payload-kv',
        data: { data: { at: 2 }, key: 'k' },
        req,
      }),
    )
  })

  it('is any other store as it is', async () => {
    const kept = new Map<string, unknown>()
    const kv = {
      get: async (key: string) => kept.get(key) ?? null,
      set: async (key: string, value: unknown) => void kept.set(key, value),
    }
    const db = { findOne: vi.fn(), upsert: vi.fn() }
    const store = getTransactionKv({
      payload: { db, kv },
    } as unknown as PayloadRequest)
    await store.set('k', { at: 3 })
    expect(await store.get('k')).toEqual({ at: 3 })
    expect(db.findOne).not.toHaveBeenCalled()
  })
})
