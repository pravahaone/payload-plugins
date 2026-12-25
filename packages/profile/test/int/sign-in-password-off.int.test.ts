import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getAuth } from '../../src/auth'
import { sendNoAccountNotice } from '../../src/auth/no-account-notice'
import { sendWelcomeMail } from '../../src/auth/welcome-mail'
import { getProfileOptions } from '../../src/options'
import {
  getCookies,
  getTotpCode,
  PASSWORD,
  startSignInSite,
} from './sign-in-site'

/**
 * A site with `signIn.password` off: nobody signs up, signs in or resets
 * with a password, a person joins by the emailed link, and a password
 * stored before the site turned them off is not counted, so the mailbox
 * still opens its account.
 */

let site: Awaited<ReturnType<typeof startSignInSite>>

beforeAll(async () => {
  site = await startSignInSite('sign_in_password_off', { password: false })
})

afterAll(async () => {
  await site.payload.db.destroy?.()
})

const stamp = Date.now().toString(36)

/** Joins by the emailed link with the terms tick, and returns the session. */
const joinByLink = async (email: string): Promise<string> => {
  await site.call('/sign-in/magic-link', {
    callbackURL: '/en/account',
    email,
    metadata: { acceptedTerms: true },
  })
  await expect
    .poll(() => site.mailedLink(email), { timeout: 30_000 })
    .toBeDefined()
  return getCookies(await site.press(site.mailedLink(email)!))
}

describe('a site with passwords off', () => {
  it('refuses a sign-up, a sign-in and a reset by password', async () => {
    const email = `no-password-${stamp}@example.test`
    const signUp = await site.call('/sign-up/email', {
      acceptedTerms: true,
      email,
      name: 'No Password',
      password: PASSWORD,
    })
    expect(signUp.status).toBe(400)
    expect(
      (
        await site.payload.find({
          collection: 'users',
          overrideAccess: true,
          where: { email: { equals: email } },
        })
      ).totalDocs,
    ).toBe(0)

    const signIn = await site.call('/sign-in/email', {
      email,
      password: PASSWORD,
    })
    expect(signIn.status).toBe(400)
    expect(getCookies(signIn)).not.toContain('session_token')

    for (const [path, body] of [
      ['/request-password-reset', { email, redirectTo: '/en/login' }],
      ['/reset-password', { newPassword: PASSWORD, token: 'a-token' }],
      ['/email-otp/request-password-reset', { email }],
    ] as const) {
      expect((await site.call(path, body)).status, path).toBe(404)
    }
  })

  it('lets a person join by the emailed link', async () => {
    const email = `joins-${stamp}@example.test`
    const cookie = await joinByLink(email)

    expect(cookie).toContain('session_token')
    const session = (await (
      await site.call('/get-session', undefined, cookie)
    ).json()) as { user: { email: string } }
    expect(session.user.email).toBe(email)
  })

  it('opens an account that holds an old password and an app by its emailed link', async () => {
    const email = `old-password-${stamp}@example.test`
    const cookie = await joinByLink(email)
    const id = await site.idOf(email)

    const enabled = await site.call('/two-factor/enable', {}, cookie)
    const { totpURI } = (await enabled.json()) as { totpURI: string }
    const verified = await site.call(
      '/two-factor/verify-totp',
      { code: getTotpCode(totpURI) },
      cookie,
    )
    expect(verified.status).toBe(200)

    // The password it set while passwords were on.
    const context = await getAuth(site.payload).$context
    await context.internalAdapter.linkAccount({
      accountId: id,
      password: await context.password.hash(PASSWORD),
      providerId: 'credential',
      userId: id,
    })

    const before = site.mailedLink(email)!.href
    await site.call('/sign-in/magic-link', {
      callbackURL: '/en/account',
      email,
    })
    await expect
      .poll(() => site.mailedLink(email)?.href, { timeout: 30_000 })
      .not.toBe(before)

    const pressed = await site.press(site.mailedLink(email)!)
    expect(pressed.headers.get('location')).not.toContain('error=')
    expect(getCookies(pressed)).toContain('session_token')
  })

  it('still takes an old password where an account change asks for one', async () => {
    const email = `turns-off-${stamp}@example.test`
    const cookie = await joinByLink(email)
    const id = await site.idOf(email)
    const enabled = await site.call('/two-factor/enable', {}, cookie)
    const { totpURI } = (await enabled.json()) as { totpURI: string }
    const verified = await site.call(
      '/two-factor/verify-totp',
      { code: getTotpCode(totpURI) },
      cookie,
    )
    const session = getCookies(verified, cookie)
    const context = await getAuth(site.payload).$context
    await context.internalAdapter.linkAccount({
      accountId: id,
      password: await context.password.hash(PASSWORD),
      providerId: 'credential',
      userId: id,
    })

    // Better Auth's two-factor routes ask for a stored password whatever
    // the site's option says; without it they refuse, with it they go on.
    const without = await site.call(
      '/two-factor/disable',
      { code: getTotpCode(totpURI), method: 'totp' },
      session,
    )
    expect(without.status).toBe(400)
    const withIt = await site.call(
      '/two-factor/disable',
      { code: getTotpCode(totpURI), method: 'totp', password: PASSWORD },
      session,
    )
    expect(withIt.status).toBe(200)
  })

  it('names no password among the other ways in of its welcome mail', async () => {
    const email = `welcome-${stamp}@example.test`
    await joinByLink(email)
    await sendWelcomeMail(site.payload, {
      userId: await site.idOf(email),
      via: 'link',
    })

    const welcome = (await site.mailsTo(email)).find((text) =>
      text.includes('You can also sign in these ways'),
    )
    expect(welcome).toContain('With a passkey, once you add one')
    expect(welcome).not.toContain('password')
  })

  it('sends an address with no account to the sign-up by emailed link', async () => {
    const options = getProfileOptions(site.payload)
    const email = `no-account-${stamp}@example.test`
    options.captcha = {
      provider: 'cloudflare-turnstile',
      secretKey: 'a-secret-for-the-stand-in',
    }
    try {
      await sendNoAccountNotice(site.payload, { asked: 'signIn', email })
    } finally {
      options.captcha = undefined
    }

    const [notice] = await site.mailsTo(email)
    expect(notice).toContain('http://localhost:3000/en/login/link-sign-up')
    expect(notice).not.toContain('/en/login/sign-up')
  })
})
