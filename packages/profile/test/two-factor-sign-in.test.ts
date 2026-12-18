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
// Joined by an emailed link: an app, and no password, passkey or provider.
const mailboxWithApp = {
  id: 'mailbox-with-app',
  grants: [],
  twoFactorEnabled: true,
}
const strong = new Set([withApp.id, staffWithApp.id, mailboxWithApp.id])
const withPassword = new Set([withApp.id, staffWithApp.id, withCode.id])

const deps = () => {
  const payload = {
    config: {
      localization: { defaultLocale: 'en', localeCodes: ['en', 'es'] },
    },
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
    find: vi.fn(async ({ where }: { where: { user: { equals: string } } }) => ({
      docs: withPassword.has(where.user.equals)
        ? [{ password: 'a-hash', providerId: 'credential' }]
        : [],
    })),
    findByID: vi.fn(async ({ id }: { id: string }) =>
      [withApp, staffWithApp, withCode, mailboxWithApp].find(
        (user) => user.id === id,
      ),
    ),
  }
  return {
    getPayload: () => payload as never,
    options: resolveProfileOptions(),
    payload,
  }
}

const route = (
  path: string,
  method: 'GET' | 'POST',
  {
    headers,
    query,
  }: { headers?: Headers; query?: Record<string, string> } = {},
) => ({
  context: {
    options: { onAPIError: { errorURL: 'https://site.test/auth/error' } },
  },
  headers,
  method,
  path,
  query,
  redirect: (url: string) => ({ redirectedTo: url }),
})

const refusal = (
  userId: string,
  path: string,
  method: 'GET' | 'POST',
  given = deps(),
  page: Parameters<typeof route>[2] = {},
) =>
  assertNoSingleFactorSignIn({ userId }, route(path, method, page), given).then(
    () => undefined,
    (thrown: { body?: { code?: string; message?: string } }) => thrown,
  )

describe('a session for an account with an app and no first step but its mailbox', () => {
  it('is opened by its emailed link and code: it has no other way in', async () => {
    for (const [path, method] of [
      ['/magic-link/verify', 'GET'],
      ['/sign-in/email-otp', 'POST'],
    ] as const) {
      expect(await refusal(mailboxWithApp.id, path, method), path).toBe(
        undefined,
      )
    }
  })
})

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

  it("is refused on a link asked for from a page, with the error page in that page's language", async () => {
    for (const path of ['/magic-link/verify', '/verify-email']) {
      expect(
        await refusal(withApp.id, path, 'GET', deps(), {
          query: { callbackURL: '/es/account' },
        }),
        path,
      ).toEqual({
        redirectedTo: `https://site.test/es/auth/error?error=${TWO_FACTOR_SIGN_IN_CODE}`,
      })
    }
  })

  it("is refused on a code typed on a page, in that page's language", async () => {
    const thrown = await refusal(
      withApp.id,
      '/sign-in/email-otp',
      'POST',
      deps(),
      { headers: new Headers({ 'content-language': 'es' }) },
    )
    expect(thrown?.body?.message).toBe(
      'Esta cuenta inicia sesión con su llave de acceso, o con su contraseña y el código de su aplicación de autenticación. Si aún no tiene contraseña, elige «¿Olvidaste tu contraseña?» para crear una.',
    )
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
