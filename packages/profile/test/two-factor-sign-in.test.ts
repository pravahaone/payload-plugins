import { describe, expect, it, vi } from 'vitest'

import { authDatabaseHooks } from '../src/auth/database-hooks'
import {
  refuseSingleFactorSignIn,
  TWO_FACTOR_SIGN_IN_CODE,
} from '../src/auth/two-factor-sign-in'
import { resolveProfileOptions } from '../src/options'

// An account the site says signs in with two factors gets no session from a
// mailbox or a provider alone; everyone else, and every other way in, passes.

const staff = { id: 'staff-1', grants: [{ role: 'shop:clerk' }] }
const member = { id: 'member-1', grants: [], twoFactorEnabled: true }

const deps = () => {
  const payload = {
    config: { localization: { defaultLocale: 'en', localeCodes: ['en'] } },
    findByID: vi.fn(async ({ id }: { id: string }) =>
      [staff, member].find((user) => user.id === id),
    ),
  }
  return {
    getPayload: () => payload as never,
    options: resolveProfileOptions({
      auth: {
        // The site's answer: whoever holds a role.
        requireTwoFactor: ({ req }) =>
          ((req.user as unknown as typeof staff)?.grants ?? []).length > 0,
      },
    }),
    payload,
  }
}

const route = (path: string, method: 'GET' | 'POST') => ({
  context: {
    options: { onAPIError: { errorURL: 'https://site.test/auth/error' } },
  },
  method,
  path,
  redirect: (url: string) => ({ redirectedTo: url }),
})

const refusal = (
  userId: string,
  path: string,
  method: 'GET' | 'POST',
  given = deps(),
) =>
  refuseSingleFactorSignIn({ userId }, route(path, method), given).then(
    () => undefined,
    (thrown: { body?: { code?: string; message?: string } }) => thrown,
  )

describe('a session for an account that signs in with two factors', () => {
  it('is refused on an emailed link or a provider, with a page that says how to sign in', async () => {
    for (const path of [
      '/magic-link/verify',
      '/verify-email',
      '/callback/:id',
    ]) {
      expect(await refusal(staff.id, path, 'GET'), path).toEqual({
        redirectedTo: `https://site.test/auth/error?error=${TWO_FACTOR_SIGN_IN_CODE}`,
      })
    }
  })

  it('is refused on an emailed code or a provider’s token, with the sentence for the form', async () => {
    for (const path of [
      '/sign-in/email-otp',
      '/email-otp/verify-email',
      '/sign-in/social',
    ]) {
      const thrown = await refusal(staff.id, path, 'POST')
      expect(thrown?.body, path).toEqual({
        code: TWO_FACTOR_SIGN_IN_CODE,
        message:
          'This account signs in with a password and a code, or with a passkey. If it has no password yet, choose "Forgot password?" to set one.',
      })
    }
  })

  it('is opened by its password, its second-factor code and its passkey without a look at the account', async () => {
    const given = deps()
    for (const path of [
      '/sign-in/email',
      '/two-factor/verify-totp',
      '/two-factor/verify-otp',
      '/two-factor/verify-backup-code',
      '/passkey/verify-authentication',
    ]) {
      expect(await refusal(staff.id, path, 'POST', given), path).toBe(undefined)
    }
    expect(given.payload.findByID).not.toHaveBeenCalled()
  })

  it('is opened for a member by every way in, two-factor turned on or not', async () => {
    for (const [path, method] of [
      ['/magic-link/verify', 'GET'],
      ['/sign-in/email-otp', 'POST'],
      ['/callback/:id', 'GET'],
    ] as const) {
      expect(await refusal(member.id, path, method), path).toBe(undefined)
    }
  })

  it('is refused where every session is made', async () => {
    const { getPayload, options } = deps()
    const hooks = authDatabaseHooks({
      currentTermsVersion: async () => null,
      getPayload,
      options,
    })

    await expect(
      hooks.session.create.before(
        { userId: staff.id },
        route('/magic-link/verify', 'GET'),
      ),
    ).rejects.toEqual({
      redirectedTo: `https://site.test/auth/error?error=${TWO_FACTOR_SIGN_IN_CODE}`,
    })
  })

  it('is opened for everyone where the app says nothing', async () => {
    const given = { ...deps(), options: resolveProfileOptions() }
    expect(await refusal(staff.id, '/magic-link/verify', 'GET', given)).toBe(
      undefined,
    )
  })
})
