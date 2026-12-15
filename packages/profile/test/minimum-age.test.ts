import { describe, expect, it, vi } from 'vitest'

import { validateBirthdate } from '../src/users/hooks/validate-birthdate'

vi.mock('../src/account/get-member-policy', () => ({
  getMemberPolicy: () => ({
    ageOfMajority: 18,
    collectBirthdate: true,
    minimumAge: 16,
    restrictMinorAccounts: true,
  }),
}))

vi.mock('../src/access', () => ({ canUpdateOtherUsers: () => false }))

const year = new Date().getUTCFullYear()

const save = async (birthdate: string) => {
  const create = vi.fn().mockResolvedValue({})
  const result = validateBirthdate({
    data: { birthdate },
    originalDoc: { id: 'u1' },
    req: { payload: { create } },
  } as never)
  return { create, result }
}

describe('a birthdate under the minimum age', () => {
  it('is refused, nothing stored, and staff are told in the journal', async () => {
    const { create, result } = await save(`${year - 10}-01-01`)
    await expect(result).rejects.toMatchObject({
      data: {
        refusal: {
          key: 'profile.refusals.birthdateUnderMinimumAge',
          values: { age: 16 },
        },
      },
    })
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'user-journal',
        data: expect.objectContaining({ event: 'age-refused', user: 'u1' }),
      }),
    )
    // Outside the save's transaction, which the refusal rolls back.
    expect(create.mock.calls[0]![0]).not.toHaveProperty('req')
  })

  it('is stored at the minimum age and over, under the age of majority too', async () => {
    const { create, result } = await save(`${year - 17}-01-01`)
    await expect(result).resolves.toEqual({ birthdate: `${year - 17}-01-01` })
    expect(create).not.toHaveBeenCalled()
  })
})
