import { beforeEach, describe, expect, it, vi } from 'vitest'

import { findPhoneOwner } from '../src/account/phones'
import { verifyPhoneEndpoint } from '../src/users/endpoints/verify-phone'
import { answerOf } from './answer'

// A number is unique only once verified: two accounts may type it, one may
// verify it.

const NUMBER = '+13125550134'
const consumePhoneNumberOTP = vi.fn()
const updatePhoneRows = vi.fn()

vi.mock('../src/auth/instance', () => ({
  authOf: () => ({ api: { consumePhoneNumberOTP } }),
}))

vi.mock('../src/account/phones', () => ({
  findPhoneOwner: vi.fn(),
  listPhoneRows: () => Promise.resolve([{ number: NUMBER, verified: false }]),
  normalizePhoneNumber: (value: string) => value,
  updatePhoneRows: (...args: unknown[]) => updatePhoneRows(...args),
}))

const verify = async () => {
  const response = await answerOf(
    verifyPhoneEndpoint.handler({
      data: { code: '123456', number: NUMBER },
      payload: { create: vi.fn(), logger: { error: vi.fn() } },
      user: { id: 'member' },
    } as never),
  )
  return { body: await response.json(), status: response.status }
}

describe('verifying a phone number', () => {
  beforeEach(() => {
    consumePhoneNumberOTP.mockReset()
    updatePhoneRows.mockReset()
  })

  it('is refused where another account has verified the number', async () => {
    vi.mocked(findPhoneOwner).mockResolvedValue({
      owner: { id: 'other' },
      row: { number: NUMBER, verified: true },
    } as never)
    const { body, status } = await verify()
    expect(status).toBe(409)
    expect(body.errors[0].data.refusal.key).toBe(
      'profile.refusals.phoneVerifiedElsewhere',
    )
    expect(updatePhoneRows).not.toHaveBeenCalled()
  })

  it('goes through where another account holds it unverified', async () => {
    vi.mocked(findPhoneOwner).mockResolvedValue({
      owner: { id: 'other' },
      row: { number: NUMBER, verified: false },
    } as never)
    const { status } = await verify()
    expect(status).toBe(200)
    expect(updatePhoneRows).toHaveBeenCalledOnce()
  })
})
