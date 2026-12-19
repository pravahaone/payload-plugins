import { describe, expect, it, vi } from 'vitest'

import { authDatabaseHooks } from '../src/auth/database-hooks'
import { needsTermsAcceptance } from '../src/lib/account-nudges'

// Only the email sign-up form, whose tick is the acceptance, stamps the
// terms; an account a provider made is unfinished until its owner accepts
// them.

vi.mock('../src/account/address-claim', () => ({
  releaseExpiredAddressClaim: async () => false,
}))

const create = (path: string) => {
  const hooks = authDatabaseHooks({
    currentTermsVersion: async () => ({ version: 'v3', versionId: 42 }),
    getPayload: () =>
      ({
        config: { localization: { localeCodes: ['en', 'es'] } },
        logger: { error: vi.fn(), warn: vi.fn() },
      }) as never,
    options: { signup: {} } as never,
  })
  return hooks.user.create.before(
    { email: 'new@example.test', name: 'Pat Doe' },
    { headers: new Headers({ 'content-language': 'es' }), path } as never,
  ) as Promise<{ data: Record<string, unknown> }>
}

describe('the terms on a new account', () => {
  it('are stamped by the email sign-up form', async () => {
    const { data } = await create('/sign-up/email')
    expect(data.termsAcceptedVersion).toBe('v3')
    expect(data.termsAcceptedAt).toEqual(expect.any(String))
    // The text, the page's language and the age the statement named.
    expect(data.termsAcceptedVersionId).toBe('42')
    expect(data.termsAcceptedLocale).toBe('es')
    expect(data.termsAcceptedMinimumAge).toBe(16)
  })

  it('are not stamped for an account a provider made, which is unfinished', async () => {
    for (const path of ['/callback/:id', '/sign-in/social']) {
      const { data } = await create(path)
      expect(data.termsAcceptedVersion, path).toBeUndefined()
      expect(needsTermsAcceptance(data, 'v3'), path).toBe(true)
      expect(data.joinUnfinished, path).toBe(true)
    }
  })

  it('leave an account made by the form finished', async () => {
    const { data } = await create('/sign-up/email')
    expect(data.joinUnfinished).toBeUndefined()
  })
})
