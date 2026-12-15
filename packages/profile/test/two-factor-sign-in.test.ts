import { describe, expect, it, vi } from 'vitest'

import { authDatabaseHooks } from '../src/auth/database-hooks'
import {
  assertNoSingleFactorSignIn,
  TWO_FACTOR_SIGN_IN_CODE,
} from '../src/auth/two-factor-sign-in'
import { resolveProfileOptions } from '../src/options'

// An account with a passkey or an authenticator app gets no session from its
// mailbox alone; every other account, and every other way in, passes. Roles
// play no part.

const withApp = { id: 'with-app', grants: [], twoFactorEnabled: true }
const staffWithApp = {
  id: 'staff-with-app',
  grants: [{ role: 'shop:clerk' }],
  twoFactorEnabled: true,
}
const withCode = { id: 'with-code', grants: [], twoFactorEnabled: true }
const strong = new Set([withApp.id, staffWithApp.id])

const deps = () => {
  const payload = {
    config: { localization: { defaultLocale: 'en', localeCodes: ['en'] } },
    count: vi.fn(
      async ({
        collection,
        where,
      }: {
        collection: string
        where: {
          and?: { user?: { equals: string } }[]
          user?: { equals: string }
        }
      }) => {
        const id = (where.user ?? where.and?.[0]?.user)?.equals ?? ''
        return {
          totalDocs: collection === 'twoFactors' && strong.has(id) ? 1 : 0,
        }
      },
    ),
    findByID: vi.fn(async ({ id }: { id: string }) =>
      [withApp, staffWithApp, withCode].find((user) => user.id === id),
    ),
  }
  return {
    getPayload: () => payload as never,
    options: resolveProfileOptions(),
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
  assertNoSingleFactorSignIn({ userId }, route(path, method), given).then(
    () => undefined,
    (thrown: { body?: { code?: string; message?: string } }) => thrown,
  )

describe('a session for an account with an authenticator app', () => {
  it('is refused on an emailed link, with a page that says how to sign in', async () => {
    for (const path of ['/magic-link/verify', '/verify-email']) {
      expect(await refusal(withApp.id, path, 'GET'), path).toEqual({
        redirectedTo: `https://site.test/auth/error?error=${TWO_FACTOR_SIGN_IN_CODE}`,
      })
    }
  })

  it('is refused on an emailed code, with the sentence for the form', async () => {
    for (const path of ['/sign-in/email-otp', '/email-otp/verify-email']) {
      const thrown = await refusal(withApp.id, path, 'POST')
      expect(thrown?.body, path).toEqual({
        code: TWO_FACTOR_SIGN_IN_CODE,
        message:
          'This account signs in with its passkey, or with its password and the code from its authenticator app. If it has no password yet, choose "Forgot password?" to set one.',
      })
    }
  })

  it('is opened by Google, Apple, its password with its code and its passkey, staff or not, without a look at the account', async () => {
    const given = deps()
    for (const userId of [withApp.id, staffWithApp.id]) {
      for (const [path, method] of [
        ['/callback/:id', 'GET'],
        ['/sign-in/social', 'POST'],
        ['/sign-in/email', 'POST'],
        ['/two-factor/verify-totp', 'POST'],
        ['/two-factor/verify-backup-code', 'POST'],
        ['/passkey/verify-authentication', 'POST'],
      ] as const) {
        expect(await refusal(userId, path, method, given), path).toBe(undefined)
      }
    }
    expect(given.payload.findByID).not.toHaveBeenCalled()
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
        { userId: staffWithApp.id },
        route('/magic-link/verify', 'GET'),
      ),
    ).rejects.toEqual({
      redirectedTo: `https://site.test/auth/error?error=${TWO_FACTOR_SIGN_IN_CODE}`,
    })
  })
})

describe('a session for an account whose second step is an emailed code', () => {
  it('is opened by every way in, the emailed link and code included', async () => {
    for (const [path, method] of [
      ['/magic-link/verify', 'GET'],
      ['/sign-in/email-otp', 'POST'],
      ['/callback/:id', 'GET'],
    ] as const) {
      expect(await refusal(withCode.id, path, method), path).toBe(undefined)
    }
  })
})
