import { beforeEach, describe, expect, it, vi } from 'vitest'

import { stepUp } from '../src/account/step-up'
import { recentSignInPlugin } from '../src/auth/recent-sign-in'

// A change to how an account is reached or recovered takes a sign-in made in
// the last ten minutes, or the account's password typed now where it has one
// and the form takes it. Nobody is asked for a password that does not exist.

const MINUTE_MS = 60 * 1000
const signedIn = (minutesAgo: number) => ({
  session: { createdAt: new Date(Date.now() - minutesAgo * MINUTE_MS) },
  user: { id: 'member-1' },
})

const findCredentialAccount = vi.fn()
const getSession = vi.fn()
const verifyPassword = vi.fn()

vi.mock('../src/auth/instance', () => ({
  getAuth: () => ({
    $context: Promise.resolve({
      internalAdapter: { findCredentialAccount },
      sessionConfig: { freshAge: 600 },
    }),
    api: { getSession, verifyPassword },
  }),
}))

const makeReq = () => {
  const payload = {
    db: {
      findOne: vi.fn().mockResolvedValue({}),
      updateOne: vi.fn().mockResolvedValue({ stepUpAttempts: 1 }),
    },
    logger: { info: vi.fn() },
  }
  return { headers: new Headers(), payload, user: { id: 'member-1' } }
}

/** The status and message key the step-up refused with, or undefined where it passed. */
const take = (typed?: { password: string }) =>
  stepUp(makeReq() as never, typed).then(
    () => undefined,
    (error: { data: { refusal: { key: string } }; status: number }) => ({
      key: error.data.refusal.key,
      status: error.status,
    }),
  )

describe('the step-up for a change to how an account is reached', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    findCredentialAccount.mockResolvedValue({ password: 'a-hash' })
    verifyPassword.mockResolvedValue({ status: true })
  })

  it('passes a sign-in made in the last ten minutes', async () => {
    getSession.mockResolvedValue(signedIn(9))

    expect(await take()).toBe(undefined)
  })

  it('refuses an older sign-in, with the one answer the page knows', async () => {
    getSession.mockResolvedValue(signedIn(11))

    const refused = await take()

    expect(refused?.status).toBe(403)
    expect(refused?.key).toBe('profile.refusals.signInAgain')
  })

  it('passes the account’s password typed now, however old the sign-in', async () => {
    getSession.mockResolvedValue(signedIn(600))

    expect(await take({ password: 'right' })).toBe(undefined)
    expect(verifyPassword).toHaveBeenCalledWith(
      expect.objectContaining({ body: { password: 'right' } }),
    )
  })

  it('refuses a wrong or missing password where the account has one, recent sign-in or not', async () => {
    getSession.mockResolvedValue(signedIn(1))
    verifyPassword.mockRejectedValueOnce(new Error('no'))

    expect((await take({ password: 'wrong' }))?.key).toBe(
      'profile.refusals.passwordWrong',
    )
    expect((await take({ password: '' }))?.key).toBe(
      'profile.refusals.passwordNeeded',
    )
  })

  it('never asks an account with no password for one: a recent sign-in passes, an older one signs in again', async () => {
    findCredentialAccount.mockResolvedValue(null)

    getSession.mockResolvedValue(signedIn(2))
    expect(await take({ password: '' })).toBe(undefined)

    getSession.mockResolvedValue(signedIn(30))
    expect((await take({ password: '' }))?.key).toBe(
      'profile.refusals.signInAgain',
    )
    expect(verifyPassword).not.toHaveBeenCalled()
  })
})

describe('how recent a sign-in the rule asks for', () => {
  // The whole configuration is imported, every plugin with it, which is slow
  // the first time.
  it('is ten minutes, set as the library’s own freshness', async () => {
    const { buildBetterAuthSchemaOptions } =
      await import('../src/auth/better-auth.config')

    expect(buildBetterAuthSchemaOptions().session.freshAge).toBe(600)
  }, 60_000)
})

describe('the sign-in library’s own routes that take the same rule', () => {
  const [hook] = recentSignInPlugin().hooks!.before!
  const session = { session: signedIn(30).session, user: { id: 'member-1' } }
  const run = (path: string, minutesAgo: number) =>
    (hook!.handler as unknown as (ctx: unknown) => Promise<unknown>)({
      context: {
        internalAdapter: { findCredentialAccount },
        session: { ...session, session: signedIn(minutesAgo).session },
        sessionConfig: { freshAge: 600 },
      },
      path,
    }).then(
      () => undefined,
      (error: { body?: { code?: string } }) => error.body?.code,
    )

  beforeEach(() => {
    findCredentialAccount.mockResolvedValue(null)
  })

  it('covers the routes that ask for a session alone, and leaves the rest to the library', () => {
    const matches = (path: string) => hook!.matcher({ path } as never)
    expect(matches('/link-social')).toBe(true)
    expect(matches('/passkey/delete-passkey')).toBe(true)
    expect(matches('/two-factor/disable')).toBe(true)
    expect(matches('/two-factor/enable')).toBe(true)
    expect(matches('/two-factor/generate-backup-codes')).toBe(true)
    expect(matches('/two-factor/get-totp-uri')).toBe(true)
    // Its own recent-sign-in check, or the current password.
    expect(matches('/unlink-account')).toBe(false)
    expect(matches('/passkey/verify-registration')).toBe(false)
    expect(matches('/change-password')).toBe(false)
  })

  it('refuses an older sign-in as the library refuses its own, and passes a recent one', async () => {
    expect(await run('/passkey/delete-passkey', 30)).toBe('SESSION_NOT_FRESH')
    expect(await run('/link-social', 30)).toBe('SESSION_NOT_FRESH')
    expect(await run('/link-social', 3)).toBe(undefined)
  })

  it('leaves two-factor changes to the password where the account has one', async () => {
    const paths = [
      '/two-factor/disable',
      '/two-factor/enable',
      '/two-factor/generate-backup-codes',
      '/two-factor/get-totp-uri',
    ]
    for (const path of paths) {
      expect(await run(path, 30), path).toBe('SESSION_NOT_FRESH')
    }

    findCredentialAccount.mockResolvedValue({ password: 'a-hash' })
    for (const path of paths) {
      expect(await run(path, 30), path).toBe(undefined)
    }
  })
})
