import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { sendWelcomeMail } from '../../src/auth/welcome-mail'
import { getCookies, PASSWORD, startSignInSite } from './sign-in-site'

/**
 * A site with `signIn.emailLink` off: the magic-link plugin is not
 * registered, so nobody asks for a link or joins by one, and the password
 * and the emailed code go on as before.
 */

let site: Awaited<ReturnType<typeof startSignInSite>>

beforeAll(async () => {
  site = await startSignInSite('sign_in_link_off', { emailLink: false })
})

afterAll(async () => {
  await site.payload.db.destroy?.()
})

const stamp = Date.now().toString(36)

/** A member with a verified address and a password. */
const member = async (prefix: string): Promise<string> => {
  const email = `${prefix}-${stamp}@example.test`
  await site.call('/sign-up/email', {
    acceptedTerms: true,
    email,
    name: 'Link Off',
    password: PASSWORD,
  })
  await site.payload.db.updateOne({
    collection: 'users',
    data: { emailVerified: true },
    where: { id: { equals: await site.idOf(email) } },
  })
  return email
}

describe('a site with the emailed link off', () => {
  it('answers no request for a link, and no press of one', async () => {
    const email = await member('no-link')
    const asked = await site.call('/sign-in/magic-link', {
      callbackURL: '/en/account',
      email,
      metadata: { acceptedTerms: true },
    })
    expect(asked.status).toBe(404)
    expect((await site.call('/magic-link/verify?token=a-token')).status).toBe(
      404,
    )
    expect((await site.mailsTo(email)).join('\n')).not.toContain(
      '/auth/sign-in-link',
    )
  })

  it('signs a member in by password and by the emailed code', async () => {
    const email = await member('code')
    const byPassword = await site.call('/sign-in/email', {
      email,
      password: PASSWORD,
    })
    expect(getCookies(byPassword)).toContain('session_token')

    const sent = await site.call('/email-otp/send-verification-otp', {
      email,
      type: 'sign-in',
    })
    expect(sent.status).toBe(200)
    const code = (await site.mailsTo(email))
      .map((text) => text.match(/\b\d{6}\b/)?.[0])
      .find(Boolean)
    const byCode = await site.call('/sign-in/email-otp', { email, otp: code })
    expect(byCode.status).toBe(200)
    expect(getCookies(byCode)).toContain('session_token')
  })

  it('leaves the sentence that names the link out of its welcome mail', async () => {
    const email = await member('welcome')
    await sendWelcomeMail(site.payload, {
      userId: await site.idOf(email),
      via: 'password',
    })

    const welcome = (await site.mailsTo(email)).find((text) =>
      text.includes('You can also sign in these ways'),
    )
    expect(welcome).toContain('With a passkey, once you add one')
    expect(welcome).not.toContain('link or code')
  })
})
