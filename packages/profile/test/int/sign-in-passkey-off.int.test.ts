import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { sendWelcomeMail } from '../../src/auth/welcome-mail'
import { getCookies, PASSWORD, startSignInSite } from './sign-in-site'

/**
 * A site with `signIn.passkey` off. The passkey plugin stays for its table;
 * nobody adds a passkey or signs in with one, and a passkey stored before
 * the site turned them off is not counted, so its holder is not asked for
 * what the site no longer takes.
 */

let site: Awaited<ReturnType<typeof startSignInSite>>

beforeAll(async () => {
  site = await startSignInSite('sign_in_passkey_off', { passkey: false })
})

afterAll(async () => {
  await site.payload.db.destroy?.()
})

const stamp = Date.now().toString(36)

/** A member with a verified address, a password and a stored passkey. */
const passkeyHolder = async (prefix: string) => {
  const email = `${prefix}-${stamp}@example.test`
  await site.call('/sign-up/email', {
    acceptedTerms: true,
    email,
    name: 'Passkey Holder',
    password: PASSWORD,
  })
  const id = await site.idOf(email)
  await site.payload.db.updateOne({
    collection: 'users',
    data: { emailVerified: true },
    where: { id: { equals: id } },
  })
  await site.payload.create({
    collection: 'passkeys',
    data: {
      backedUp: false,
      counter: 0,
      credentialID: `credential-${id}`,
      deviceType: 'singleDevice',
      publicKey: 'not-a-key',
      user: id,
    },
    overrideAccess: true,
  })
  return { email, id }
}

describe('a site with passkeys off', () => {
  it('keeps the passkey table, and closes the routes that add a passkey or sign in with one', async () => {
    expect(site.payload.collections.passkeys).toBeDefined()

    const { email } = await passkeyHolder('doors')
    const signedIn = await site.call('/sign-in/email', {
      email,
      password: PASSWORD,
    })
    const cookie = getCookies(signedIn)
    for (const path of [
      '/passkey/generate-register-options',
      '/passkey/generate-authenticate-options',
    ]) {
      expect((await site.call(path, undefined, cookie)).status, path).toBe(404)
    }
    for (const path of [
      '/passkey/verify-registration',
      '/passkey/verify-authentication',
    ]) {
      expect((await site.call(path, { response: {} }, cookie)).status).toBe(404)
    }
  })

  it('asks a member who holds a passkey for an emailed code, never for the passkey', async () => {
    const { email, id } = await passkeyHolder('holder')
    // The mark the passkey left on its account while passkeys were on.
    await site.payload.db.updateOne({
      collection: 'users',
      data: { twoFactorEnabled: true },
      where: { id: { equals: id } },
    })

    const signedIn = await site.call('/sign-in/email', {
      email,
      password: PASSWORD,
    })
    expect(await signedIn.json()).toMatchObject({
      twoFactorMethods: ['otp'],
      twoFactorRedirect: true,
    })
    const pending = getCookies(signedIn)
    expect(
      await (await site.call('/two-factor/methods', undefined, pending)).json(),
    ).toEqual({ backupCodes: false, methods: ['otp'] })
    expect((await site.call('/two-factor/send-otp', {}, pending)).status).toBe(
      200,
    )
  })

  it('opens such a member by the emailed link, the passkey not counted against the mailbox', async () => {
    const { email } = await passkeyHolder('by-link')
    await site.call('/sign-in/magic-link', {
      callbackURL: '/en/account',
      email,
    })
    await expect
      .poll(() => site.mailedLink(email)?.pathname, { timeout: 30_000 })
      .toBe('/en/auth/sign-in-link')

    const pressed = await site.press(site.mailedLink(email)!)
    expect(pressed.headers.get('location')).not.toContain('error=')
    expect(getCookies(pressed)).toContain('session_token')
  })

  it('names no passkey among the other ways in of its welcome mail', async () => {
    const { email, id } = await passkeyHolder('welcome')
    await sendWelcomeMail(site.payload, { userId: id, via: 'password' })

    const welcome = (await site.mailsTo(email)).find((text) =>
      text.includes('You can also sign in these ways'),
    )
    expect(welcome).toContain('With a link or code we email to')
    expect(welcome).not.toContain('passkey')
  })
})
