import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { getAuth } from '../../src/auth'
import { PASSWORD, startSignInSite } from './sign-in-site'

/**
 * A person who signed up with a password and never opened the first mail
 * proves the address the first time a mailed link or code signs them in.
 * Better Auth then clears what access the account had before the proof, and
 * asks for a row under an id it derives itself to hold that work. The site
 * here lets a create carry its own id, as one that loads old records does:
 * an id that is no UUID would reach the table and be refused.
 */

let site: Awaited<ReturnType<typeof startSignInSite>>

beforeAll(async () => {
  site = await startSignInSite(
    'unconfirmed_address',
    {},
    { allowIDOnCreate: true },
  )
})

// Every request here comes from one client, which Better Auth counts.
beforeEach(async () => {
  await site.payload.db.deleteMany({ collection: 'rateLimits', where: {} })
})

afterEach(() => {
  vi.useRealTimers()
})

afterAll(async () => {
  await site.payload.db.destroy?.()
})

const stamp = Date.now().toString(36)
let made = 0

/** An account made with a password, whose first mail is never opened. */
const signUp = async (): Promise<string> => {
  const email = `unconfirmed-${stamp}-${++made}@example.test`
  const answer = await site.call('/sign-up/email', {
    acceptedTerms: true,
    email,
    name: 'Not Confirmed',
    password: PASSWORD,
  })
  expect(answer.status).toBe(200)
  return email
}

/** What the newest mail to an address that has a match for `pattern` matched. */
const mailed = async (to: string, pattern: RegExp): Promise<string> =>
  (await site.mailsTo(to))
    .reverse()
    .map((text) => text.match(pattern)?.[0])
    .find(Boolean)!

const isConfirmed = async (email: string): Promise<boolean> =>
  (
    (await site.payload.findByID({
      collection: 'users',
      depth: 0,
      id: await site.idOf(email),
      overrideAccess: true,
    })) as unknown as { emailVerified: boolean }
  ).emailVerified

const count = async (
  collection: 'accounts' | 'sessions',
  email: string,
): Promise<number> =>
  (
    await site.payload.count({
      collection,
      overrideAccess: true,
      where: { user: { equals: await site.idOf(email) } },
    })
  ).totalDocs

describe('an account whose address is not confirmed yet', () => {
  it('is signed in by a mailed link, which confirms the address', async () => {
    const email = await signUp()
    expect(await isConfirmed(email)).toBe(false)

    const asked = await site.call('/sign-in/magic-link', {
      callbackURL: '/en/account',
      email,
      metadata: { acceptedTerms: true },
    })
    expect(asked.status).toBe(200)
    const link = new URL(await mailed(email, /https?:\/\/\S+sign-in-link\S+/))
    const pressed = await site.press(link)

    expect(pressed.status).toBe(302)
    expect(pressed.headers.get('location')).not.toContain('error=')
    expect(await isConfirmed(email)).toBe(true)
    expect(await count('sessions', email)).toBe(1)
  })

  it('is signed in by a mailed code, which confirms the address', async () => {
    const email = await signUp()

    const asked = await site.call('/email-otp/send-verification-otp', {
      email,
      type: 'sign-in',
    })
    expect(asked.status).toBe(200)
    const signedIn = await site.call('/sign-in/email-otp', {
      email,
      otp: await mailed(email, /\b\d{6}\b/),
    })

    expect(signedIn.status).toBe(200)
    expect(await isConfirmed(email)).toBe(true)
    expect(await count('sessions', email)).toBe(1)
  })

  it('loses the password it was made with at that first proof', async () => {
    const email = await signUp()
    expect(await count('accounts', email)).toBe(1)

    await site.call('/email-otp/send-verification-otp', {
      email,
      type: 'sign-in',
    })
    await site.call('/sign-in/email-otp', {
      email,
      otp: await mailed(email, /\b\d{6}\b/),
    })

    // Nobody had proven the address when that password was set.
    expect(await count('accounts', email)).toBe(0)
    const withPassword = await site.call('/sign-in/email', {
      email,
      password: PASSWORD,
    })
    expect(withPassword.status).toBe(401)
  })

  it('sets a new password by a mailed link, and is still to confirm', async () => {
    const email = await signUp()

    await site.call('/request-password-reset', { email, redirectTo: '/' })
    const link = await mailed(email, /https?:\/\/\S+\/reset-password\/\S+/)
    const reset = await site.call('/reset-password', {
      newPassword: `${PASSWORD}-new`,
      token: new URL(link).pathname.split('/').at(-1),
    })
    const withPassword = await site.call('/sign-in/email', {
      email,
      password: `${PASSWORD}-new`,
    })

    expect(reset.status).toBe(200)
    expect(withPassword.status).toBe(403)
    expect(await withPassword.json()).toMatchObject({
      code: 'EMAIL_NOT_VERIFIED',
    })
    expect(await isConfirmed(email)).toBe(false)
  })

  it('is mailed the confirmation again when a password sign-in is refused, once a minute', async () => {
    const email = await signUp()
    const confirmations = async (): Promise<number> =>
      (await site.mailsTo(email)).filter((text) =>
        text.includes('/auth/verify-email'),
      ).length
    const saying = async (words: string): Promise<number> =>
      (await site.mailsTo(email)).filter((text) => text.includes(words)).length
    const signIn = async (password = PASSWORD): Promise<number> =>
      (await site.call('/sign-in/email', { email, password })).status

    // The mail of the sign-up took this minute's turn.
    expect(await confirmations()).toBe(1)
    expect(await saying('An account was just created')).toBe(1)
    expect(await signIn()).toBe(403)
    expect(await confirmations()).toBe(1)

    vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ['Date'] })
    // Only a person who knows the password has it sent.
    expect(await signIn(`${PASSWORD}-wrong`)).toBe(401)
    expect(await confirmations()).toBe(1)
    expect(await signIn()).toBe(403)
    expect(await confirmations()).toBe(2)
    // It says what happened now; the account may be weeks old.
    expect(await saying('so the sign-in is waiting')).toBe(1)
    expect(await saying('An account was just created')).toBe(1)
    expect(await signIn()).toBe(403)
    expect(await confirmations()).toBe(2)
  })
})

describe('every row Better Auth writes', () => {
  it('has an id the database made, the row held for the clean-up too', async () => {
    const { internalAdapter } = await getAuth(site.payload).$context
    const identifier = `held:${stamp}`
    const email = await signUp()
    await site.call('/email-otp/send-verification-otp', {
      email,
      type: 'sign-in',
    })
    await site.call('/sign-in/email-otp', {
      email,
      otp: await mailed(email, /\b\d{6}\b/),
    })

    const held = await internalAdapter.reserveVerificationValue({
      expiresAt: new Date(Date.now() + 60_000),
      identifier,
      value: 'held',
    })

    expect(held).toBe(true)
    const rows = await Promise.all(
      (['sessions', 'users', 'verifications'] as const).map((collection) =>
        site.payload.find({ collection, limit: 100, overrideAccess: true }),
      ),
    )
    const ids = [
      (await internalAdapter.findVerificationValue(identifier))?.id,
      ...rows.flatMap(({ docs }) => docs.map((row) => String(row.id))),
    ]
    // Version 7 is the database's own, in the order the rows were made.
    expect(ids.map((id) => id?.[14])).toEqual(ids.map(() => '7'))
  })
})
