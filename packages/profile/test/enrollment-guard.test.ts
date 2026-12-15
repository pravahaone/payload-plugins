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

const getCode = async (promise: Promise<unknown>) =>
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
      await getCode(run({ accounts: [{ providerId: 'credential' }] })),
    ).toBe(undefined)
    expect(await getCode(run({ accounts: [{ providerId: 'google' }] }))).toBe(
      undefined,
    )
    expect(await getCode(run({ accounts: [], passkeys: 1 }))).toBe(undefined)
  })

  it('lets an account whose only way in is the mailbox through', async () => {
    expect(await getCode(run({ accounts: [] }))).toBe(undefined)
    expect(
      await getCode(
        run({ accounts: [], path: '/passkey/generate-register-options' }),
      ),
    ).toBe(undefined)
  })

  it('refuses an unverified address, whatever else it has', async () => {
    expect(
      await getCode(
        run({ accounts: [{ providerId: 'credential' }], emailVerified: false }),
      ),
    ).toBe('ENROLLMENT_EMAIL_UNVERIFIED')
  })
})
