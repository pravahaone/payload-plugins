import { describe, expect, it, vi } from 'vitest'

import { setReceiptingEntity } from '../src/collections/donation-receipt'
import { getLegalEntity } from '../src/server/locations'

vi.mock('../src/server/locations', () => ({ getLegalEntity: vi.fn() }))

// The entity a receipt names is fixed when the donation is recorded, so moving
// a location to another entity later does not move donations already made.

const runSetReceiptingEntity = (
  data: Record<string, unknown>,
  originalDoc?: Record<string, unknown>,
) =>
  setReceiptingEntity({
    data,
    operation: originalDoc ? 'update' : 'create',
    originalDoc,
    req: { payload: {} },
  } as never) as Promise<Record<string, unknown>>

describe('the receipting entity on a donation', () => {
  it("is its location's entity when recorded, unless one is entered", async () => {
    vi.mocked(getLegalEntity).mockResolvedValue({ id: 'trust' } as never)
    expect(
      (await runSetReceiptingEntity({ location: 'hall' })).receiptingEntity,
    ).toBe('trust')
    expect(
      (
        await runSetReceiptingEntity({
          location: 'hall',
          receiptingEntity: 'fund',
        })
      ).receiptingEntity,
    ).toBe('fund')
    expect(
      (
        await runSetReceiptingEntity({
          location: 'hall',
          receiptedBy: 'giving-platform',
        })
      ).receiptingEntity,
    ).toBeUndefined()
  })

  it('stays when the location later changes entity, and follows a corrected location', async () => {
    vi.mocked(getLegalEntity).mockResolvedValue({ id: 'other' } as never)
    const stored = { location: 'hall', receiptingEntity: 'trust' }
    expect(
      (
        await runSetReceiptingEntity(
          { amount: 5, receiptingEntity: 'trust' },
          stored,
        )
      ).receiptingEntity,
    ).toBe('trust')
    expect(
      (
        await runSetReceiptingEntity(
          { location: 'annex', receiptingEntity: 'trust' },
          stored,
        )
      ).receiptingEntity,
    ).toBe('other')
  })

  it('names none where the site has no entity on file', async () => {
    vi.mocked(getLegalEntity).mockResolvedValue(null)
    expect(
      (await runSetReceiptingEntity({ location: 'hall' })).receiptingEntity,
    ).toBeUndefined()
  })
})
