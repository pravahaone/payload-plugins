import { describe, expect, it, vi } from 'vitest'

import { enforceMinorRestriction } from '../src/users/hooks/enforce-minor-restriction'

vi.mock('../src/account/member-policy', () => ({
  memberPolicy: () => ({ minimumAgeYears: 13, restrictMinorAccounts: true }),
}))

const MINOR_BIRTHDATE = `${new Date().getUTCFullYear() - 5}-01-01`
const RESTRICTED_AT = '2026-01-01T00:00:00.000Z'

const save = async (
  doc: Record<string, unknown>,
  previousDoc: Record<string, unknown>,
) => {
  const update = vi.fn().mockResolvedValue({})
  const create = vi.fn().mockResolvedValue({})
  await enforceMinorRestriction({
    doc: { birthdate: MINOR_BIRTHDATE, id: 'u1', ...doc },
    previousDoc,
    req: { payload: { create, logger: { info: vi.fn() }, update } },
  } as never)
  return { create, update }
}

describe('enforceMinorRestriction', () => {
  it('restricts a minor once, and not again on the member’s own save, which cannot read the flag', async () => {
    const first = await save({}, {})
    expect(first.update).toHaveBeenCalledTimes(1)
    expect(first.create).toHaveBeenCalledTimes(1)

    const again = await save({}, { minorRestrictedAt: RESTRICTED_AT })
    expect(again.update).not.toHaveBeenCalled()
    expect(again.create).not.toHaveBeenCalled()
  })

  it('reads the flag on the saved document where the saver may read it', async () => {
    const { update } = await save(
      { minorRestrictedAt: RESTRICTED_AT },
      { minorRestrictedAt: null },
    )
    expect(update).not.toHaveBeenCalled()
  })
})
