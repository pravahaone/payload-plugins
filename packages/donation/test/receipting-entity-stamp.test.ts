import { describe, expect, it, vi } from 'vitest'

import { stampReceiptingEntity } from '../src/collections/donation-receipt'
import { readLegalEntity } from '../src/server/places'

vi.mock('../src/server/places', () => ({ readLegalEntity: vi.fn() }))

// The entity a receipt names is fixed when the gift is recorded, so moving
// a location to another entity later does not move gifts already given.

const stamp = (
  data: Record<string, unknown>,
  originalDoc?: Record<string, unknown>,
) =>
  stampReceiptingEntity({
    data,
    operation: originalDoc ? 'update' : 'create',
    originalDoc,
    req: { payload: {} },
  } as never) as Promise<Record<string, unknown>>

describe('the receipting entity on a gift', () => {
  it("is its location's entity when recorded, unless one is entered", async () => {
    vi.mocked(readLegalEntity).mockResolvedValue({ id: 'trust' } as never)
    expect((await stamp({ location: 'hall' })).receiptingEntity).toBe('trust')
    expect(
      (await stamp({ location: 'hall', receiptingEntity: 'fund' }))
        .receiptingEntity,
    ).toBe('fund')
    expect(
      (await stamp({ location: 'hall', receiptedBy: 'giving-platform' }))
        .receiptingEntity,
    ).toBeUndefined()
  })

  it('stays when the location later changes entity, and follows a corrected location', async () => {
    vi.mocked(readLegalEntity).mockResolvedValue({ id: 'other' } as never)
    const stored = { location: 'hall', receiptingEntity: 'trust' }
    expect(
      (await stamp({ amount: 5, receiptingEntity: 'trust' }, stored))
        .receiptingEntity,
    ).toBe('trust')
    expect(
      (await stamp({ location: 'annex', receiptingEntity: 'trust' }, stored))
        .receiptingEntity,
    ).toBe('other')
  })

  it('names none where the site has no entity on file', async () => {
    vi.mocked(readLegalEntity).mockResolvedValue(null)
    expect((await stamp({ location: 'hall' })).receiptingEntity).toBeUndefined()
  })
})
