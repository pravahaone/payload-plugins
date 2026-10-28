import { describe, expect, it } from 'vitest'

import { enrollmentGuardPlugin } from '../src/auth/enrollment-guard'

type Accounts = { providerId: string }[]

const [hook] = enrollmentGuardPlugin().hooks!.before!

const ctx = ({
  accounts,
  emailVerified = true,
  passkeys = 0,
  path = '/two-factor/enable',
}: {
  accounts: Accounts
  emailVerified?: boolean
  passkeys?: number
  path?: string
}) => ({
  path,
  context: {
    session: {
      session: { id: 's', userId: 'u' },
      user: { id: 'u', emailVerified },
    },
    internalAdapter: { findAccounts: async () => accounts },
    adapter: { count: async () => passkeys },
  },
})

const run = (input: Parameters<typeof ctx>[0]) =>
  (hook!.handler as unknown as (c: unknown) => Promise<unknown>)(ctx(input))

const codeOf = async (promise: Promise<unknown>) =>
  promise.then(
    () => undefined,
    (error: { body?: { code?: string } }) => error.body?.code,
  )

describe('enrollmentGuardPlugin', () => {
  it('guards the enrollment endpoints and nothing else', () => {
    const matches = (path: string) => hook!.matcher({ path } as never)
    expect(matches('/two-factor/enable')).toBe(true)
    expect(matches('/passkey/generate-register-options')).toBe(true)
    expect(matches('/passkey/verify-registration')).toBe(true)
    expect(matches('/two-factor/disable')).toBe(false)
    expect(matches('/sign-in/email')).toBe(false)
  })

  it('lets a password, a provider or a passkey through', async () => {
    expect(
      await codeOf(run({ accounts: [{ providerId: 'credential' }] })),
    ).toBe(undefined)
    expect(await codeOf(run({ accounts: [{ providerId: 'google' }] }))).toBe(
      undefined,
    )
    expect(await codeOf(run({ accounts: [], passkeys: 1 }))).toBe(undefined)
  })

  it('refuses an account whose only way in is the mailbox', async () => {
    expect(await codeOf(run({ accounts: [] }))).toBe(
      'ENROLLMENT_NO_FIRST_FACTOR',
    )
    expect(
      await codeOf(
        run({ accounts: [], path: '/passkey/generate-register-options' }),
      ),
    ).toBe('ENROLLMENT_NO_FIRST_FACTOR')
  })

  it('refuses an unverified address, whatever else it has', async () => {
    expect(
      await codeOf(
        run({ accounts: [{ providerId: 'credential' }], emailVerified: false }),
      ),
    ).toBe('ENROLLMENT_EMAIL_UNVERIFIED')
  })
})
