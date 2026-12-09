import { describe, expect, it, vi } from 'vitest'

import { authDatabaseHooks } from '../src/auth/database-hooks'
import { needsTermsAcceptance } from '../src/lib/account-nudges'

// Only the email sign-up form, whose tick is the acceptance, stamps the
// terms; an account a provider made is asked by the terms prompt.

vi.mock('../src/account/address-claim', () => ({
  releaseExpiredAddressClaim: async () => false,
}))

const create = (path: string) => {
  const hooks = authDatabaseHooks({
    currentTermsVersion: async () => 'v3',
    getPayload: () => ({ logger: { error: vi.fn(), warn: vi.fn() } }) as never,
    options: { signup: {} } as never,
  })
  return hooks.user.create.before(
    { email: 'new@example.test', name: 'Pat Doe' },
    { path } as never,
  ) as Promise<{ data: Record<string, unknown> }>
}

describe('the terms on a new account', () => {
  it('are stamped by the email sign-up form', async () => {
    const { data } = await create('/sign-up/email')
    expect(data.termsAcceptedVersion).toBe('v3')
    expect(data.termsAcceptedAt).toEqual(expect.any(String))
  })

  it('are left to the prompt for an account a provider made', async () => {
    for (const path of ['/callback/:id', '/sign-in/social']) {
      const { data } = await create(path)
      expect(data.termsAcceptedVersion, path).toBeUndefined()
      expect(needsTermsAcceptance(data, 'v3'), path).toBe(true)
    }
  })
})
