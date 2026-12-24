import { createHmac } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import {
  createPayloadRequest,
  getPayload,
  handleEndpoints,
  type DatabaseKVAdapter,
  type Payload,
} from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { mergeUsers } from '../../src/account/merge-users'
import { updatePhoneRows } from '../../src/account/phones'
import { getAuth, describeTwoFactorReset } from '../../src/auth'
import {
  getProfileOptions,
  type ResolvedProfileOptions,
} from '../../src/options'
import { getAnswer } from '../answer'

/**
 * Signing in and two-step verification against a real database: which
 * second step a sign-in offers, which routes the mailbox alone opens, and
 * how two-step is turned on, off and reset.
 */

let payload: Payload
let sink: string

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = mkdtempSync(join(tmpdir(), 'two-step-mail-'))
  ;(getMessagingOptions(payload).mail as { sink?: string }).sink = sink
})

// Better Auth allows three two-factor requests in ten seconds per address,
// and every request here comes from the same one.
beforeEach(async () => {
  await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const BASE = 'http://localhost:3000/api/auth'

/** The page a mailed reset link opens. */
const RESET_PAGE = '/auth/two-factor-reset'

/** The messages the sink holds for an address, oldest first. */
const mailTo = (to: string): { subject: string; text: string }[] =>
  readdirSync(sink)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')))
    .filter((mail) => mail.to === to)

/** The link to `path` in the newest message to an address that has one. */
const linkIn = (to: string, path: string): URL => {
  const texts = mailTo(to)
    .map((mail) => mail.text)
    .reverse()
  const links = texts.flatMap((text) => text.match(/https?:\/\/\S+/g) ?? [])
  return new URL(links.find((link) => link.includes(path))!)
}

/** The page a sign-in mail opens, which waits for a press. */
const SIGN_IN_LINK = '/auth/sign-in-link'

/**
 * Opens an emailed link to the auth routes. A sign-in link is pressed, as
 * the button on its page does: its own query, sent to Better Auth's route.
 */
const open = (link: URL): Promise<Response> =>
  call(
    link.pathname.endsWith(SIGN_IN_LINK)
      ? `/magic-link/verify${link.search}`
      : `${link.pathname.replace('/api/auth', '')}${link.search}`,
  )

/** The cookies to send next: `given`, with those the response set replacing theirs. */
const getCookies = (response: Response, given = ''): string => {
  const jar = new Map(
    given
      .split('; ')
      .filter(Boolean)
      .map((pair) => [pair.split('=')[0]!, pair] as const),
  )
  for (const each of response.headers.getSetCookie()) {
    const pair = each.split(';')[0]!
    jar.set(pair.split('=')[0]!, pair)
  }
  return [...jar.values()].join('; ')
}

const call = (
  path: string,
  body?: object,
  cookie = '',
  method = body ? 'POST' : 'GET',
  language?: string,
): Promise<Response> =>
  getAuth(payload).handler(
    new Request(`${BASE}${path}`, {
      ...(body ? { body: JSON.stringify(body) } : {}),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        ...(cookie ? { cookie } : {}),
        ...(language ? { 'content-language': language } : {}),
      },
      method,
    }),
  )

/** The six-digit code an authenticator app shows now for a `totpURI`. */
const totpCode = (uri: string): string => {
  const secret = new URL(uri).searchParams.get('secret')!
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const char of secret.replace(/=+$/, '')) {
    bits += alphabet.indexOf(char).toString(2).padStart(5, '0')
  }
  const key = Buffer.from(
    bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)),
  )
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)))
  const hmac = createHmac('sha1', key).update(counter).digest()
  const offset = hmac[hmac.length - 1]! & 0xf
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(
    6,
    '0',
  )
}

const PASSWORD = 'int-test-password-1'

/** Runs `run` with the site's two-step settings changed, then puts them back. */
const withTwoFactor = async (
  settings: Partial<ResolvedProfileOptions['twoFactor']>,
  run: () => Promise<void>,
) => {
  const twoFactor = getProfileOptions(payload).twoFactor
  const before = { ...twoFactor }
  Object.assign(twoFactor, settings)
  try {
    await run()
  } finally {
    Object.assign(twoFactor, before)
  }
}

/** A member with a verified address and a password, signed in. */
const member = async (prefix: string) => {
  const email = `${prefix}-${Date.now().toString(36)}@example.test`
  await call('/sign-up/email', {
    acceptedTerms: true,
    email,
    name: 'Two Step',
    password: PASSWORD,
  })
  const { id } = (
    await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      where: { email: { equals: email } },
    })
  ).docs[0]!
  await payload.db.updateOne({
    collection: 'users',
    data: { emailVerified: true },
    where: { id: { equals: id } },
  })
  const signedIn = await call('/sign-in/email', { email, password: PASSWORD })
  return { cookie: getCookies(signedIn), email, id }
}

/** Sets up an authenticator app on a signed-in account; the session is replaced. */
const addApp = async (cookie: string) => {
  const enabled = await call(
    '/two-factor/enable',
    { password: PASSWORD },
    cookie,
  )
  const { totpURI } = (await enabled.json()) as { totpURI: string }
  const verified = await call(
    '/two-factor/verify-totp',
    { code: totpCode(totpURI) },
    cookie,
  )
  expect(verified.status).toBe(200)
  return { cookie: getCookies(verified, cookie), uri: totpURI }
}

describe('an account with an authenticator app', () => {
  it('cannot be opened with the mailbox alone: no emailed code after a reset, and no emailed link', async () => {
    const { cookie, email } = await member('app-holder')
    await addApp(cookie)

    // Whoever holds the mailbox sets a new password.
    await call('/request-password-reset', { email, redirectTo: '/reset' })
    const token = linkIn(email, '/reset-password/').pathname.split('/').at(-1)!
    const newPassword = 'int-test-password-2'
    expect((await call('/reset-password', { newPassword, token })).status).toBe(
      200,
    )

    const signedIn = await call('/sign-in/email', {
      email,
      password: newPassword,
    })
    expect(await signedIn.json()).toMatchObject({
      twoFactorMethods: ['totp'],
      twoFactorRedirect: true,
    })

    const before = mailTo(email).length
    const sent = await call('/two-factor/send-otp', {}, getCookies(signedIn))
    expect(sent.status).toBe(403)
    expect((await sent.json()).code).toBe('SIGN_IN_NEEDS_TWO_FACTORS')
    expect(mailTo(email)).toHaveLength(before)

    await call('/sign-in/magic-link', { callbackURL: '/', email })
    const opened = await open(linkIn(email, SIGN_IN_LINK))
    expect(opened.status).toBe(302)
    expect(opened.headers.get('location')).toContain(
      'error=SIGN_IN_NEEDS_TWO_FACTORS',
    )
    expect(opened.headers.getSetCookie().join()).not.toContain('session_token=')
  })

  it("is refused in the language of the page that asked: a link's error page, and a code's sentence", async () => {
    const { cookie, email } = await member('app-spanish')
    await addApp(cookie)

    await call('/sign-in/magic-link', { callbackURL: '/es/account', email })
    const opened = await open(linkIn(email, SIGN_IN_LINK))
    expect(opened.headers.get('location')).toContain(
      '/es/auth/error?error=SIGN_IN_NEEDS_TWO_FACTORS',
    )

    const signedIn = await call('/sign-in/email', { email, password: PASSWORD })
    const sent = await call(
      '/two-factor/send-otp',
      {},
      getCookies(signedIn),
      'POST',
      'es',
    )
    expect(sent.status).toBe(403)
    expect((await sent.json()).message).toMatch(/^Esta cuenta inicia sesión/)
  })

  it('is offered the emailed code where it has neither, and the emailed link opens it', async () => {
    const { cookie, email } = await member('code-holder')
    expect(
      (
        await call(
          '/two-factor/enable',
          { method: 'otp', password: PASSWORD },
          cookie,
        )
      ).status,
    ).toBe(200)

    const signedIn = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await signedIn.json()).toMatchObject({ twoFactorMethods: ['otp'] })
    expect(
      (await call('/two-factor/send-otp', {}, getCookies(signedIn))).status,
    ).toBe(200)

    await call('/sign-in/magic-link', { callbackURL: '/', email })
    const opened = await open(linkIn(email, SIGN_IN_LINK))
    expect(opened.status).toBe(302)
    expect(opened.headers.getSetCookie().join()).toContain('session_token=')
  })
  it('is offered its passkey alone where it has one, and is never sent a code', async () => {
    const { cookie, email, id } = await member('passkey-holder')
    await call(
      '/two-factor/enable',
      { method: 'otp', password: PASSWORD },
      cookie,
    )
    await payload.create({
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

    const signedIn = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await signedIn.json()).toMatchObject({
      twoFactorMethods: ['passkey'],
    })
    expect(
      (await call('/two-factor/send-otp', {}, getCookies(signedIn))).status,
    ).toBe(403)
  })
  it('is asked for its passkey after a mailed password reset though two-step was never turned on', async () => {
    const { email, id } = await member('passkey-only')
    await payload.create({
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

    // Whoever holds the mailbox sets a new password.
    await call('/request-password-reset', { email, redirectTo: '/reset' })
    const token = linkIn(email, '/reset-password/').pathname.split('/').at(-1)!
    const newPassword = 'int-test-password-3'
    expect((await call('/reset-password', { newPassword, token })).status).toBe(
      200,
    )

    const signedIn = await call('/sign-in/email', {
      email,
      password: newPassword,
    })
    expect(await signedIn.json()).toMatchObject({
      twoFactorMethods: ['passkey'],
      twoFactorRedirect: true,
    })
    expect(signedIn.headers.getSetCookie().join()).not.toMatch(
      /session_token=[^;]/,
    )
  })
  it('is offered the emailed code, and opened by the emailed link, where the site keeps the fallback', async () => {
    const { cookie, email } = await member('fallback')
    await addApp(cookie)

    await withTwoFactor({ emailAndTextFallback: true }, async () => {
      const signedIn = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      expect(await signedIn.json()).toMatchObject({
        twoFactorMethods: ['totp', 'otp'],
      })
      expect(
        (await call('/two-factor/send-otp', {}, getCookies(signedIn))).status,
      ).toBe(200)

      await call('/sign-in/magic-link', { callbackURL: '/', email })
      const opened = await open(linkIn(email, SIGN_IN_LINK))
      expect(opened.headers.getSetCookie().join()).toContain('session_token=')
    })
  })
})

/** The newest six-digit code mailed to an address. */
const codeIn = (to: string): string =>
  mailTo(to)
    .map((mail) => mail.text.match(/\b\d{6}\b/)?.[0])
    .filter(Boolean)
    .at(-1)!

describe('an account whose one first step is its mailbox, with an app', () => {
  /** Joins by an emailed link, with no password, and turns on an app. */
  const joinedByLink = async (prefix: string) => {
    const email = `${prefix}-${Date.now().toString(36)}@example.test`
    await call('/sign-in/magic-link', {
      metadata: { acceptedTerms: true },
      callbackURL: '/en/account',
      email,
    })
    const joined = await open(linkIn(email, SIGN_IN_LINK))
    const signedIn = getCookies(joined)
    const enabled = await call('/two-factor/enable', {}, signedIn)
    const { totpURI } = (await enabled.json()) as { totpURI: string }
    const verified = await call(
      '/two-factor/verify-totp',
      { code: totpCode(totpURI) },
      signedIn,
    )
    expect(verified.status).toBe(200)
    const { id } = (
      await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0]!
    await payload.db.deleteMany({ collection: 'sessions', where: {} })
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    return { email, id, uri: totpURI }
  }

  /** Asks for an emailed link and opens it, as a browser with no cookie. */
  const openNewLink = async (email: string) => {
    const before = mailTo(email).length
    await call('/sign-in/magic-link', { callbackURL: '/en/account', email })
    expect(mailTo(email)).toHaveLength(before + 1)
    return open(linkIn(email, SIGN_IN_LINK))
  }

  const sessions = async (id: number | string) =>
    (
      await payload.count({
        collection: 'sessions',
        overrideAccess: true,
        where: { user: { equals: id } },
      })
    ).totalDocs

  const signedIn = async (cookie: string) =>
    ((await (await call('/get-session', undefined, cookie)).json()) as null | {
      user?: unknown
    }) !== null

  it('is opened by its emailed link, having no other way in', async () => {
    const { email, id } = await joinedByLink('link-with-app')

    const opened = await openNewLink(email)
    expect(opened.status).toBe(302)
    expect(opened.headers.get('location')).toBe(
      'http://localhost:3000/en/account',
    )
    expect(await sessions(id)).toBe(1)
    expect(await signedIn(getCookies(opened))).toBe(true)
  })

  it('is opened by an emailed code too', async () => {
    const { email, id } = await joinedByLink('code-with-app')
    await call('/email-otp/send-verification-otp', { email, type: 'sign-in' })
    const code = mailTo(email)
      .at(-1)!
      .text.match(/\b(\d{6})\b/)![1]!
    const opened = await call('/sign-in/email-otp', { email, otp: code })
    expect(opened.status).toBe(200)
    expect(await sessions(id)).toBe(1)
  })

  it('has its emailed link refused once it has another whole way in: a passkey, or a password', async () => {
    const withPasskey = await joinedByLink('link-and-passkey')
    await payload.create({
      collection: 'passkeys',
      data: {
        backedUp: false,
        counter: 0,
        credentialID: `credential-${withPasskey.id}`,
        deviceType: 'singleDevice',
        publicKey: 'not-a-key',
        user: withPasskey.id,
      },
      overrideAccess: true,
    })
    const refused = await openNewLink(withPasskey.email)
    expect(refused.headers.get('location')).toContain(
      'error=SIGN_IN_NEEDS_TWO_FACTORS',
    )

    const { cookie, email } = await member('password-and-app')
    await addApp(cookie)
    const alsoRefused = await openNewLink(email)
    expect(alsoRefused.headers.get('location')).toContain(
      'error=SIGN_IN_NEEDS_TWO_FACTORS',
    )
  })

  /** A passkey for an account that joined by link and turned on an app. */
  const withPasskeyToo = async (prefix: string) => {
    const account = await joinedByLink(prefix)
    await payload.create({
      collection: 'passkeys',
      data: {
        backedUp: false,
        counter: 0,
        credentialID: `credential-${account.id}`,
        deviceType: 'singleDevice',
        publicKey: 'not-a-key',
        user: account.id,
      },
      overrideAccess: true,
    })
    return account
  }

  it("is never asked for its app's code, with a passkey added and still no password: the mailbox alone opens nothing", async () => {
    const { email, id } = await withPasskeyToo('passkey-app-no-password')

    // No session, and no pending sign-in for a code to finish.
    const refused = await openNewLink(email)
    expect(refused.headers.get('location')).toContain(
      'error=SIGN_IN_NEEDS_TWO_FACTORS',
    )
    expect(refused.headers.getSetCookie().join()).not.toContain('two_factor=')
    expect(await sessions(id)).toBe(0)
  })

  it("is never asked for its app's code where the site lets the mailbox in: the link and the emailed code open the session at once", async () => {
    const { email } = await withPasskeyToo('passkey-app-fallback')

    // Better Auth asks a second step after a password, and nowhere else.
    await withTwoFactor({ emailAndTextFallback: true }, async () => {
      const opened = await openNewLink(email)
      expect(opened.headers.get('location')).toBe(
        'http://localhost:3000/en/account',
      )
      expect(opened.headers.getSetCookie().join()).not.toContain('two_factor=')
      expect(await signedIn(getCookies(opened))).toBe(true)

      await call('/email-otp/send-verification-otp', { email, type: 'sign-in' })
      const code = mailTo(email)
        .at(-1)!
        .text.match(/\b(\d{6})\b/)![1]!
      const byCode = await call('/sign-in/email-otp', { email, otp: code })
      expect(byCode.status).toBe(200)
      expect(await byCode.json()).not.toHaveProperty('twoFactorRedirect')
      expect(await signedIn(getCookies(byCode))).toBe(true)
    })
  })
})

describe('mandatory two-step verification', () => {
  it('asks a new account for an emailed code at its first password sign-in, and refuses to turn it off', async () => {
    await withTwoFactor({ mode: 'mandatory' }, async () => {
      const email = `mandatory-${Date.now().toString(36)}@example.test`
      await call('/sign-up/email', {
        acceptedTerms: true,
        email,
        name: 'Mandatory',
        password: PASSWORD,
      })
      const { id, twoFactorEnabled } = (
        await payload.find({
          collection: 'users',
          depth: 0,
          overrideAccess: true,
          where: { email: { equals: email } },
        })
      ).docs[0] as { id: string; twoFactorEnabled?: boolean }
      expect(twoFactorEnabled).toBe(true)
      await payload.db.updateOne({
        collection: 'users',
        data: { emailVerified: true },
        where: { id: { equals: id } },
      })

      const signedIn = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      expect(await signedIn.json()).toMatchObject({
        twoFactorMethods: ['otp'],
        twoFactorRedirect: true,
      })
      const pending = getCookies(signedIn)
      expect((await call('/two-factor/send-otp', {}, pending)).status).toBe(200)
      const verified = await call(
        '/two-factor/verify-otp',
        { code: codeIn(email) },
        pending,
      )
      expect(verified.status).toBe(200)

      const refused = await call(
        '/two-factor/disable',
        { password: PASSWORD },
        getCookies(verified),
      )
      expect(refused.status).toBe(403)
      expect((await refused.json()).code).toBe('TWO_FACTOR_REQUIRED')
    })
  })

  it('turns it on for an account made before, at its next password sign-in', async () => {
    const { email } = await member('before-mandatory')
    await withTwoFactor({ mode: 'mandatory' }, async () => {
      const signedIn = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      expect(await signedIn.json()).toMatchObject({
        twoFactorMethods: ['otp'],
        twoFactorRedirect: true,
      })
    })
  })
})

describe('a password sign-in with a wrong password', () => {
  /** Whether two-step is on for the account, as its row says. */
  const twoStepOn = async (id: number | string) =>
    (
      (await payload.findByID({
        collection: 'users',
        depth: 0,
        id,
        overrideAccess: true,
      })) as { twoFactorEnabled?: boolean | null }
    ).twoFactorEnabled === true

  /** Signs in with a wrong password, then with the right one. */
  const wrongThenRight = async (email: string, id: number | string) => {
    const refused = await call('/sign-in/email', {
      email,
      password: 'not-the-password',
    })
    expect(refused.status).toBe(401)
    expect(await twoStepOn(id)).toBe(false)

    const signedIn = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await signedIn.json()).toMatchObject({ twoFactorRedirect: true })
    expect(await twoStepOn(id)).toBe(true)
  }

  it('changes nothing on an account with a passkey, whose two-step is on from the passkey', async () => {
    const { email, id } = await member('wrong-password-passkey')
    await payload.create({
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
    expect(await twoStepOn(id)).toBe(true)
    const refused = await call('/sign-in/email', {
      email,
      password: 'not-the-password',
    })
    expect(refused.status).toBe(401)
    const signedIn = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await signedIn.json()).toMatchObject({ twoFactorRedirect: true })
    expect(await twoStepOn(id)).toBe(true)
  })

  it('leaves two-step off where the site keeps it on for everyone, until the password is given', async () => {
    const { email, id } = await member('wrong-password-mandatory')
    await withTwoFactor({ mode: 'mandatory' }, () => wrongThenRight(email, id))
  })
})

describe('signing up', () => {
  it('by password is refused without the terms tick, for a new address and a taken one alike', async () => {
    const { email: taken } = await member('taken')
    for (const email of [
      `untaken-${Date.now().toString(36)}@example.test`,
      taken,
    ]) {
      const refused = await call('/sign-up/email', {
        email,
        name: 'No Tick',
        password: PASSWORD,
      })
      expect(refused.status, email).toBe(400)
      expect((await refused.json()).code, email).toBe('TERMS_NOT_ACCEPTED')
    }
  })

  it('by emailed link makes an account once the tick was sent, and it can add a passkey, an app and Google', async () => {
    const email = `by-link-${Date.now().toString(36)}@example.test`

    // Without the tick an unknown address is answered alike and mailed nothing.
    const untick = await call('/sign-in/magic-link', {
      callbackURL: '/',
      email,
    })
    expect(await untick.json()).toEqual({ status: true })
    expect(mailTo(email)).toHaveLength(0)

    await call('/sign-in/magic-link', {
      metadata: { acceptedTerms: true },
      callbackURL: '/',
      email,
    })
    const opened = await open(linkIn(email, SIGN_IN_LINK))
    expect(opened.status).toBe(302)
    const cookie = getCookies(opened)
    const made = (
      await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0] as { emailVerified?: boolean }
    expect(made.emailVerified).toBe(true)

    expect(
      (await call('/passkey/generate-register-options', undefined, cookie))
        .status,
    ).toBe(200)
    const app = await call('/two-factor/enable', {}, cookie)
    expect(app.status).toBe(200)
    expect((await app.json()).totpURI).toContain('otpauth://')
    const google = await call(
      '/link-social',
      { callbackURL: '/', provider: 'google' },
      cookie,
    )
    expect(google.status).toBe(200)
    expect((await google.json()).url).toContain('accounts.google.com')
  })
})

/** How many browsers, and pending challenges, Better Auth remembers for an account. */
const remembered = async (id: number | string) =>
  (
    await payload.count({
      collection: 'verifications',
      overrideAccess: true,
      where: { value: { equals: String(id) } },
    })
  ).totalDocs

/** Signs in with the password and the app's code, remembering this browser. */
const signInTrusted = async (email: string, uri: string) => {
  const pending = await call('/sign-in/email', { email, password: PASSWORD })
  const verified = await call(
    '/two-factor/verify-totp',
    { code: totpCode(uri), trustDevice: true },
    getCookies(pending),
  )
  expect(verified.status).toBe(200)
  return getCookies(verified)
}

describe('turning two-step verification off', () => {
  it('is refused without a code, and with one it mails every address and forgets remembered browsers', async () => {
    const { cookie, email, id } = await member('turns-off')
    const { uri } = await addApp(cookie)
    const session = await signInTrusted(email, uri)
    expect(await remembered(id)).toBeGreaterThan(0)

    const refused = await call(
      '/two-factor/disable',
      { password: PASSWORD },
      session,
    )
    expect(refused.status).toBe(400)
    expect((await refused.json()).code).toBe('TWO_FACTOR_CODE_NEEDED')

    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    const turnedOff = await call(
      '/two-factor/disable',
      { code: totpCode(uri), password: PASSWORD },
      session,
    )
    expect(turnedOff.status).toBe(200)
    expect(mailTo(email).at(-1)?.subject).toBe(
      'Two-step verification was turned off',
    )
    expect(await remembered(id)).toBe(0)
  })
})

describe('remembered browsers', () => {
  it('are forgotten by a password reset and by signing out everywhere', async () => {
    const { cookie, email, id } = await member('forgets')
    const { uri } = await addApp(cookie)

    await signInTrusted(email, uri)
    expect(await remembered(id)).toBeGreaterThan(0)
    await call('/request-password-reset', { email, redirectTo: '/reset' })
    const token = linkIn(email, '/reset-password/').pathname.split('/').at(-1)!
    await call('/reset-password', { newPassword: PASSWORD, token })
    expect(await remembered(id)).toBe(0)

    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    const session = await signInTrusted(email, uri)
    expect(await remembered(id)).toBeGreaterThan(0)
    expect((await call('/revoke-sessions', {}, session)).status).toBe(200)
    expect(await remembered(id)).toBe(0)
  })
})

describe('the owner of an account', () => {
  it('is mailed when backup codes are renewed and when a passkey is removed', async () => {
    const { email, id, ...signedIn } = await member('notified')
    const { cookie } = await addApp(signedIn.cookie)
    expect(
      (
        await call(
          '/two-factor/generate-backup-codes',
          { password: PASSWORD },
          cookie,
        )
      ).status,
    ).toBe(200)
    expect(mailTo(email).at(-1)?.subject).toBe(
      'New backup codes were made for your account',
    )

    const passkey = await payload.create({
      collection: 'passkeys',
      data: {
        backedUp: false,
        counter: 0,
        credentialID: `removed-${id}`,
        deviceType: 'singleDevice',
        publicKey: 'not-a-key',
        user: id,
      },
      overrideAccess: true,
    })
    expect(
      (await call('/passkey/delete-passkey', { id: passkey.id }, cookie))
        .status,
    ).toBe(200)
    expect(mailTo(email).at(-1)?.subject).toBe(
      'A passkey was removed from your account',
    )
  })
})

describe('a reset of a lost authenticator app', () => {
  const DAY = 24 * 60 * 60 * 1000

  /** An account with an app, its reset asked for midway through a sign-in. */
  const asked = async (prefix: string) => {
    const { cookie, email, id } = await member(prefix)
    const { uri } = await addApp(cookie)
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    expect(
      (await call('/two-factor/reset', {}, getCookies(pending))).status,
    ).toBe(200)
    return { email, id, link: linkIn(email, RESET_PAGE), uri }
  }

  /** Presses the button on the page a mailed link opens: posts its token. */
  const outcome = async (link: URL, cookie = '') => {
    const pressed = await call(
      '/two-factor/reset',
      {
        token: link.searchParams.get('token'),
        ...(link.searchParams.get('cancel') ? { cancel: '1' } : {}),
      },
      cookie,
    )
    return new URL(pressed.headers.get('location')!).searchParams.get('error')
  }

  const state = async (id: number | string) =>
    (await payload.db.findOne({
      collection: 'users',
      select: { twoFactorEnabled: true, twoFactorResetAt: true },
      where: { id: { equals: id } },
    })) as { twoFactorEnabled?: boolean; twoFactorResetAt?: null | string }

  const skipWaitPeriod = (id: number | string) =>
    payload.db.updateOne({
      collection: 'users',
      data: {
        twoFactorResetAt: new Date(Date.now() - 8 * DAY).toISOString(),
      },
      where: { id: { equals: id } },
    })

  it('waits 7 days, then removes the app after a fresh password sign-in and turns two-step off', async () => {
    const { email, id, link } = await asked('reset-voluntary')

    expect(await outcome(link)).toBe('TWO_FACTOR_RESET_STARTED')
    expect((await state(id)).twoFactorResetAt).toBeTruthy()
    expect(mailTo(email).at(-1)?.subject).toBe(
      'A reset of two-step verification was started',
    )
    expect(await outcome(link)).toBe('TWO_FACTOR_RESET_WAITING')

    await skipWaitPeriod(id)
    expect(await outcome(link)).toBe('TWO_FACTOR_RESET_SIGN_IN')
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await outcome(link, getCookies(pending))).toBe(
      'TWO_FACTOR_RESET_DONE',
    )

    expect(await state(id)).toMatchObject({
      twoFactorEnabled: false,
      twoFactorResetAt: null,
    })
    const { totalDocs: apps } = await payload.count({
      collection: 'twoFactors',
      overrideAccess: true,
      where: { user: { equals: id } },
    })
    expect(apps).toBe(0)
    const journal = await payload.find({
      collection: 'user-journal',
      overrideAccess: true,
      where: { user: { equals: id } },
    })
    expect(journal.docs.map((entry) => entry.event)).toContain(
      'two-factor-reset',
    )
  })

  it('leaves the emailed code in mandatory mode', async () => {
    const { email, id, link } = await asked('reset-mandatory')
    await withTwoFactor({ mode: 'mandatory' }, async () => {
      await outcome(link)
      await skipWaitPeriod(id)
      const pending = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      expect(await outcome(link, getCookies(pending))).toBe(
        'TWO_FACTOR_RESET_DONE',
      )
      expect((await state(id)).twoFactorEnabled).toBe(true)
      const signedIn = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      expect(await signedIn.json()).toMatchObject({ twoFactorMethods: ['otp'] })
    })
  })

  it('is cancelled by a sign-in that passes the second step, and by its cancel link', async () => {
    const first = await asked('reset-cancelled')
    await outcome(first.link)
    const pending = await call('/sign-in/email', {
      email: first.email,
      password: PASSWORD,
    })
    await call(
      '/two-factor/verify-totp',
      { code: totpCode(first.uri) },
      getCookies(pending),
    )
    expect((await state(first.id)).twoFactorResetAt ?? null).toBeNull()
    expect(await outcome(first.link)).toBe('TWO_FACTOR_RESET_INVALID')

    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    const second = await asked('reset-cancel-link')
    await outcome(second.link)
    const cancel = new URL(second.link)
    cancel.searchParams.set('cancel', '1')
    expect(await outcome(cancel)).toBe('TWO_FACTOR_RESET_CANCELLED')
    expect((await state(second.id)).twoFactorResetAt ?? null).toBeNull()
  })

  it('is cancelled by staff clearing it, and its mailed link does not start it again', async () => {
    const staff = (await payload.create({
      collection: 'users',
      data: {
        email: `reset-staff-${Date.now().toString(36)}@staff.example`,
        name: 'Staff',
        password: PASSWORD,
      } as never,
      overrideAccess: true,
    })) as { id: string }
    const { id, link } = await asked('reset-staff-cancel')
    await outcome(link)
    expect((await state(id)).twoFactorResetAt).toBeTruthy()
    await payload.update({
      collection: 'users',
      data: { twoFactorResetAt: null } as never,
      id,
      overrideAccess: false,
      user: { ...staff, collection: 'users' } as never,
    })
    expect((await state(id)).twoFactorResetAt ?? null).toBeNull()
    expect(await outcome(link)).toBe('TWO_FACTOR_RESET_INVALID')
    expect((await state(id)).twoFactorResetAt ?? null).toBeNull()
  })

  // Mail gateways fetch every link in a message before the reader sees it,
  // so a GET of the reset route must change nothing.
  describe('changes nothing on a GET', () => {
    /** A GET of the reset route for the mailed token, as a scanner sends. */
    const fetched = async (link: URL, { cancel = false, cookie = '' } = {}) => {
      await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
      const token = link.searchParams.get('token')!
      const answer = await call(
        `/two-factor/reset?token=${token}${cancel ? '&cancel=1' : ''}`,
        undefined,
        cookie,
      )
      expect(answer.status).not.toBe(429)
      return answer
    }

    it('does not start the wait or mail anyone', async () => {
      const { email, id, link } = await asked('reset-get-start')
      const sent = mailTo(email).length
      await fetched(link)
      expect((await state(id)).twoFactorResetAt ?? null).toBeNull()
      expect(mailTo(email)).toHaveLength(sent)
    })

    it('sends a link mailed when it pointed at the route on to the page', async () => {
      const { link } = await asked('reset-get-redirect')
      const token = link.searchParams.get('token')!
      const answer = await fetched(link, { cancel: true })
      const page = new URL(answer.headers.get('location')!)
      expect(page.pathname).toMatch(/^\/[a-z]{2}\/auth\/two-factor-reset$/)
      expect(page.searchParams.get('token')).toBe(token)
      expect(page.searchParams.get('cancel')).toBe('1')
    })

    it('does not cancel a started reset', async () => {
      const { id, link } = await asked('reset-get-cancel')
      await skipWaitPeriod(id)
      await fetched(link, { cancel: true })
      expect((await state(id)).twoFactorResetAt).toBeTruthy()
    })

    it('does not remove the app once the wait is over', async () => {
      const { email, id, link } = await asked('reset-get-remove')
      await skipWaitPeriod(id)
      const pending = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      await fetched(link, { cookie: getCookies(pending) })
      expect((await state(id)).twoFactorEnabled).toBe(true)
      const { totalDocs: apps } = await payload.count({
        collection: 'twoFactors',
        overrideAccess: true,
        where: { user: { equals: id } },
      })
      expect(apps).toBe(1)
    })
  })

  it('is asked for with a POST that has no body, as the second-step page sends', async () => {
    const { cookie, email } = await member('reset-no-body')
    await addApp(cookie)
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    const sent = mailTo(email).length
    const asking = await call(
      '/two-factor/reset',
      undefined,
      getCookies(pending),
      'POST',
    )
    expect(asking.status).toBe(200)
    expect(mailTo(email)).toHaveLength(sent + 1)
    expect(mailTo(email).at(-1)?.subject).toBe('Reset two-step verification')
  })

  it('mails links to the page, never to the route', async () => {
    const { email, id, link } = await asked('reset-page-links')
    expect(link.pathname).toMatch(/^\/[a-z]{2}\/auth\/two-factor-reset$/)
    expect(link.searchParams.get('cancel')).toBeNull()

    expect(await outcome(link)).toBe('TWO_FACTOR_RESET_STARTED')
    const cancel = linkIn(email, RESET_PAGE)
    expect(cancel.pathname).toBe(link.pathname)
    expect(cancel.searchParams.get('token')).toBe(
      link.searchParams.get('token'),
    )
    expect(cancel.searchParams.get('cancel')).toBe('1')
    expect(mailTo(email).at(-1)?.text).not.toContain('/api/auth/')

    expect(await outcome(cancel)).toBe('TWO_FACTOR_RESET_CANCELLED')
    expect((await state(id)).twoFactorResetAt ?? null).toBeNull()
  })

  it("takes the page's form, posted with the sign-in's cookie", async () => {
    const { email, id, link } = await asked('reset-form')
    /** Posts the page's form as a browser does. */
    const submit = (cookie = '') =>
      getAuth(payload).handler(
        new Request(`${BASE}/two-factor/reset`, {
          body: new URLSearchParams({
            token: link.searchParams.get('token')!,
          }).toString(),
          headers: {
            'content-type': 'application/x-www-form-urlencoded',
            origin: 'http://localhost:3000',
            ...(cookie ? { cookie } : {}),
          },
          method: 'POST',
        }),
      )
    const located = (answer: Response) =>
      new URL(answer.headers.get('location')!).searchParams.get('error')

    expect(located(await submit())).toBe('TWO_FACTOR_RESET_STARTED')
    await skipWaitPeriod(id)
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    expect(located(await submit(getCookies(pending)))).toBe(
      'TWO_FACTOR_RESET_DONE',
    )
    expect((await state(id)).twoFactorEnabled).toBe(false)
  })

  it('tells its page what the press would do, and nothing for a made-up token', async () => {
    const { link } = await asked('reset-described')
    const token = link.searchParams.get('token')!

    expect(await describeTwoFactorReset(payload, 'made-up')).toBeUndefined()
    expect(await describeTwoFactorReset(payload, token)).toEqual({
      action: `${payload.config.serverURL}/api/auth/two-factor/reset`,
      days: 7,
      started: false,
    })
    await outcome(link)
    expect(await describeTwoFactorReset(payload, token)).toMatchObject({
      started: true,
    })
  })
})

describe('staff', () => {
  it('cannot turn off two-step verification for someone, delete their app, or start their reset', async () => {
    const staff = (await payload.create({
      collection: 'users',
      data: {
        email: `two-step-staff-${Date.now().toString(36)}@staff.example`,
        name: 'Staff',
        password: PASSWORD,
      } as never,
      overrideAccess: true,
    })) as { id: string }
    const asStaff = {
      overrideAccess: false,
      user: { ...staff, collection: 'users', email: 'x@staff.example' },
    } as unknown as { overrideAccess: false; user: never }
    const { cookie, id } = await member('guarded')
    await addApp(cookie)

    await payload.update({
      collection: 'users',
      data: {
        twoFactorEnabled: false,
        twoFactorResetAt: new Date().toISOString(),
      } as never,
      id,
      ...asStaff,
    })
    const after = (await payload.db.findOne({
      collection: 'users',
      select: { twoFactorEnabled: true, twoFactorResetAt: true },
      where: { id: { equals: id } },
    })) as { twoFactorEnabled?: boolean; twoFactorResetAt?: null | string }
    expect(after.twoFactorEnabled).toBe(true)
    expect(after.twoFactorResetAt ?? null).toBeNull()

    await expect(
      payload.delete({
        collection: 'twoFactors',
        where: { user: { equals: id } },
        ...asStaff,
      }),
    ).rejects.toThrow()
    const { totalDocs } = await payload.count({
      collection: 'twoFactors',
      overrideAccess: true,
      where: { user: { equals: id } },
    })
    expect(totalDocs).toBe(1)
  })
})

describe('phone verification', () => {
  it('counts parallel requests one after another, so one code leaves', async () => {
    const { id } = await member('parallel-texts')
    await payload.update({
      collection: 'users',
      data: { phones: [{ number: '+13125550199' }] } as never,
      id,
      overrideAccess: true,
    })
    const texts: string[] = []
    const site = payload as unknown as {
      sendSMS?: (message: { to: string }) => Promise<void>
    }
    site.sendSMS = async ({ to }) => {
      texts.push(to)
    }
    try {
      const endpoint = (payload.collections.users!.config.endpoints || []).find(
        (candidate) => candidate.path === '/request-phone-verification',
      )!
      const ask = async () => {
        const req = await createPayloadRequest({ payload })
        Object.assign(req, {
          data: { number: '+13125550199' },
          user: { collection: 'users', id },
        })
        return (await getAnswer(endpoint.handler(req))).status
      }
      const statuses = await Promise.all([ask(), ask(), ask(), ask(), ask()])
      expect(statuses.filter((status) => status === 200)).toHaveLength(1)
      expect(texts).toHaveLength(1)
    } finally {
      delete site.sendSMS
    }
  })

  it('sends one code for more requests than the pool has connections, the store slow', async () => {
    const { id } = await member('pool-texts')
    await payload.update({
      collection: 'users',
      data: { phones: [{ number: '+13125550198' }] } as never,
      id,
      overrideAccess: true,
    })
    const texts: string[] = []
    const site = payload as unknown as {
      sendSMS?: (message: { to: string }) => Promise<void>
    }
    site.sendSMS = async ({ to }) => {
      texts.push(to)
    }
    // Every database read of the store's rows waits, so all the requests
    // queue on the account's row while the first holds it.
    const { collectionSlug } = payload.kv as DatabaseKVAdapter
    const { db } = payload
    const findOne = db.findOne
    db.findOne = (async (args: Parameters<typeof findOne>[0]) => {
      const found = await findOne.call(db, args)
      if (args.collection === collectionSlug) {
        await new Promise((resolve) => setTimeout(resolve, 150))
      }
      return found
    }) as typeof findOne
    try {
      const endpoint = (payload.collections.users!.config.endpoints || []).find(
        (candidate) => candidate.path === '/request-phone-verification',
      )!
      const ask = async () => {
        const req = await createPayloadRequest({ payload })
        Object.assign(req, {
          data: { number: '+13125550198' },
          user: { collection: 'users', id },
        })
        return (await getAnswer(endpoint.handler(req))).status
      }
      const statuses = await Promise.all(Array.from({ length: 12 }, ask))
      expect(statuses.filter((status) => status === 200)).toHaveLength(1)
      expect(texts).toHaveLength(1)
    } finally {
      db.findOne = findOne
      delete site.sendSMS
    }
  }, 20_000)

  it('answers that no code was sent when the text provider refuses it', async () => {
    const { id } = await member('refused-verification')
    await payload.update({
      collection: 'users',
      data: { phones: [{ number: '+13125550155' }] } as never,
      id,
      overrideAccess: true,
    })
    const site = payload as unknown as {
      sendSMS?: (message: { to: string }) => Promise<void>
    }
    site.sendSMS = async () => {
      throw new Error('The text provider is down.')
    }
    try {
      const endpoint = (payload.collections.users!.config.endpoints || []).find(
        (candidate) => candidate.path === '/request-phone-verification',
      )!
      const req = await createPayloadRequest({ payload })
      Object.assign(req, {
        data: { number: '+13125550155' },
        user: { collection: 'users', id },
      })
      const answer = await getAnswer(endpoint.handler(req))
      expect(answer.status).toBe(502)
      expect(await answer.json()).toMatchObject({
        errors: [
          { data: { refusal: { key: 'profile.refusals.codeNotSent' } } },
        ],
      })
    } finally {
      delete site.sendSMS
    }
  })

  it('leaves the same phone data on the profile for a number another profile has verified as for a free one', async () => {
    const free = '+13125550146'
    const held = '+13125550147'
    const holder = await member('phone-holder')
    await updatePhoneRows({
      mutate: () => [
        {
          isPrimary: true,
          number: held,
          verified: true,
          verifiedAt: new Date().toISOString(),
        },
      ],
      payload,
      req: await createPayloadRequest({ payload }),
      userId: holder.id,
    })
    const { phones: holderPhones } = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: holder.id,
      overrideAccess: true,
    })) as { phones?: { number: string; verified?: boolean | null }[] }
    expect(holderPhones).toMatchObject([{ number: held, verified: true }])

    const texts: string[] = []
    const site = payload as unknown as {
      sendSMS?: (message: { to: string }) => Promise<void>
    }
    site.sendSMS = async ({ to }) => {
      texts.push(to)
    }

    /** A request to the app's API with a session's cookie: its status and body. */
    const callApi = async (cookie: string, path: string, body?: object) => {
      const response = await handleEndpoints({
        config,
        request: new Request(new URL(`/api${path}`, 'http://localhost:3000'), {
          ...(body ? { body: JSON.stringify(body) } : {}),
          headers: { 'content-type': 'application/json', cookie },
          method: body ? 'POST' : 'GET',
        }),
      })
      return {
        body: (await response.json()) as Record<string, unknown>,
        status: response.status,
      }
    }

    /**
     * Asks for a code for `number` on a new member's one row: the answer,
     * the member's profile as the member reads it, and when the request ran.
     */
    const requestCode = async (prefix: string, number: string) => {
      const asker = await member(prefix)
      await payload.update({
        collection: 'users',
        data: { phones: [{ number }] } as never,
        id: asker.id,
        overrideAccess: true,
      })
      const from = Date.now()
      const answer = await callApi(
        asker.cookie,
        '/users/request-phone-verification',
        { number },
      )
      const until = Date.now()
      const read = await callApi(asker.cookie, `/users/${asker.id}?depth=0`)
      expect(read.status).toBe(200)
      return { answer, from, profile: read.body, until }
    }

    /**
     * Returns the profile's phone data as the member reads it, with the
     * row's id and number in both its forms given as their type, and a time
     * inside the request given as `'during the request'`.
     */
    const getPhoneShape = ({
      from,
      profile,
      until,
    }: Awaited<ReturnType<typeof requestCode>>) => {
      const getMoment = (value: unknown) =>
        typeof value === 'string' &&
        Date.parse(value) >= from &&
        Date.parse(value) <= until
          ? 'during the request'
          : value
      return {
        fields: Object.keys(profile)
          .filter((key) => /phone/i.test(key))
          .sort(),
        phoneNumber: profile.phoneNumber,
        phoneNumberVerified: profile.phoneNumberVerified,
        phones: (profile.phones as Record<string, unknown>[]).map((row) => ({
          ...row,
          fields: Object.keys(row).sort(),
          id: typeof row.id,
          nationalNumber: typeof row.nationalNumber,
          number: typeof row.number,
          verificationRequestedAt: getMoment(row.verificationRequestedAt),
        })),
        updatedAt: getMoment(profile.updatedAt),
      }
    }

    try {
      const onFree = await requestCode('phone-free', free)
      const onHeld = await requestCode('phone-held', held)
      expect(onFree.answer).toEqual({ body: { ok: true }, status: 200 })
      expect(onHeld.answer).toEqual(onFree.answer)
      // Only the free number is texted.
      expect(texts).toEqual([free])
      expect(getPhoneShape(onFree).phones[0]).toMatchObject({
        verificationRequestedAt: 'during the request',
      })
      expect(getPhoneShape(onHeld)).toStrictEqual(getPhoneShape(onFree))
    } finally {
      delete site.sendSMS
    }
  })
})

describe('closing an account with two-step on', () => {
  it('locks after five wrong codes for an account with no password, as for one with a password', async () => {
    const email = `no-password-${Date.now().toString(36)}@example.test`
    await call('/sign-in/magic-link', {
      metadata: { acceptedTerms: true },
      callbackURL: '/',
      email,
    })
    const cookie = getCookies(await open(linkIn(email, SIGN_IN_LINK)))
    const enabled = await call('/two-factor/enable', { method: 'otp' }, cookie)
    expect(enabled.status).toBe(200)
    const session = getCookies(enabled, cookie)
    const person = (
      await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0]!
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/request-account-deletion',
    )!
    const close = async () => {
      const req = await createPayloadRequest({ payload })
      Object.assign(req, {
        data: { code: '000000', method: 'totp' },
        headers: new Headers({ cookie: session }),
        user: { ...person, collection: 'users', twoFactorEnabled: true },
      })
      return (await getAnswer(endpoint.handler(req))).status
    }
    for (let wrong = 0; wrong < 5; wrong += 1) {
      expect(await close()).toBe(400)
    }
    expect(await close()).toBe(429)
  })
})

describe('a right answer sent at once with eight wrong ones', () => {
  const TIMED = '429 with the time left'
  type Check = (args: {
    body: { code?: string; password?: string }
  }) => Promise<unknown>

  /**
   * Sends one right answer and eight wrong ones at once, and gives the
   * answers, the wrong ones sorted. The wrong ones are checked only once
   * the right one has reached its check, and the right one's check ends only
   * once the wrong ones have answered: the right one has read the lock
   * before any wrong one is counted, and its check ends after the lock.
   */
  const burst = async (
    check: 'verifyPassword' | 'verifyTOTP',
    right: () => string,
    send: (answer: string) => Promise<string>,
  ): Promise<{ right: string; wrong: string[] }> => {
    const api = getAuth(payload).api as unknown as Record<string, Check>
    const original = api[check]!
    const answer = right()
    const wrongAnswer = answer === '000000' ? '111111' : '000000'
    let reached = () => {}
    const rightReached = new Promise<void>((resolve) => {
      reached = resolve
    })
    let answered = () => {}
    const wrongAnswered = new Promise<void>((resolve) => {
      answered = resolve
    })
    api[check] = async (args) => {
      if ((args.body.code ?? args.body.password) === answer) {
        reached()
        await wrongAnswered
      } else {
        await rightReached
      }
      return original(args)
    }
    try {
      const rightStatus = send(answer)
      const wrong = await Promise.all(
        Array.from({ length: 8 }, () => send(wrongAnswer)),
      )
      answered()
      return { right: await rightStatus, wrong: wrong.sort() }
    } finally {
      api[check] = original
    }
  }

  /** Five wrong answers are counted; those past them find the lock. */
  const COUNTED_THEN_LOCKED = [
    '400',
    '400',
    '400',
    '400',
    '400',
    '429',
    '429',
    '429',
  ]

  /** The same, where each 429 says how long the lock has left. */
  const COUNTED_THEN_TIMED = COUNTED_THEN_LOCKED.map((status) =>
    status === '429' ? TIMED : status,
  )

  /** The status alone of each answer. */
  const getStatuses = (answers: string[]) =>
    answers.map((answer) => answer.slice(0, 3))

  /**
   * Sends a request to close the account, and gives its status, and whether
   * a 429 says how long the lock has left.
   */
  const closing =
    (id: number | string, cookie: string, body: Record<string, unknown>) =>
    async (answer: string): Promise<string> => {
      const endpoint = (payload.collections.users!.config.endpoints || []).find(
        (candidate) => candidate.path === '/request-account-deletion',
      )!
      const person = await payload.findByID({
        collection: 'users',
        depth: 0,
        id,
        overrideAccess: true,
      })
      const req = await createPayloadRequest({ payload })
      Object.assign(req, {
        data: { ...body, [body.method ? 'code' : 'password']: answer },
        headers: new Headers({ cookie }),
        user: { ...person, collection: 'users' },
      })
      const response = await getAnswer(endpoint.handler(req))
      if (response.status !== 429) return String(response.status)
      const { errors } = (await response.json()) as {
        errors: { data?: { retryAfterMs?: number } }[]
      }
      return errors[0]?.data?.retryAfterMs === undefined ? '429' : TIMED
    }

  /** Asks to turn two-step off on the server, past the per-address limit. */
  const turningOff =
    (cookie: string, body: Record<string, unknown>) =>
    (answer: string): Promise<string> =>
      getAuth(payload)
        .api.disableTwoFactor({
          body: {
            ...body,
            [body.method ? 'code' : 'password']: answer,
          } as never,
          headers: new Headers({ cookie }),
        })
        .then(
          () => '200',
          (error: { statusCode?: number }) => String(error.statusCode ?? 500),
        )

  /** Whether two-step is still on for the account. */
  const stillOn = async (id: number | string) =>
    (
      (await payload.findByID({
        collection: 'users',
        depth: 0,
        id,
        overrideAccess: true,
      })) as { twoFactorEnabled?: boolean }
    ).twoFactorEnabled

  it('is refused for a code to close the account, once the wrong ones have locked it', async () => {
    const { cookie: signedIn, id } = await member('code-burst')
    const { cookie, uri } = await addApp(signedIn)

    const statuses = await burst(
      'verifyTOTP',
      () => totpCode(uri),
      closing(id, cookie, { method: 'totp', password: PASSWORD }),
    )

    // The wrong ones still hashing the password when the right one reached
    // its code may find the lock at the password, with its time left.
    expect(getStatuses(statuses.wrong)).toEqual(COUNTED_THEN_LOCKED)
    expect(statuses.right).toBe('429')
  })

  it('is refused for a password to close the account, once the wrong ones have locked it', async () => {
    const { cookie, id } = await member('password-burst')

    const statuses = await burst(
      'verifyPassword',
      () => PASSWORD,
      closing(id, cookie, {}),
    )

    // Alike to the last detail, so the refusal does not tell the right one.
    expect(statuses.wrong).toEqual(COUNTED_THEN_TIMED)
    expect(statuses.right).toBe(TIMED)
  })

  it('is refused for a password to close the account, after a lock that has run out', async () => {
    const { cookie, id } = await member('lapsed-burst')
    await payload.db.updateOne({
      collection: 'users',
      data: {
        stepUpAttempts: 5,
        stepUpLockUntil: new Date(Date.now() - 1000).toISOString(),
      },
      where: { id: { equals: id } },
    })
    // A slow read of the lock, so the wrong ones overlap on any machine:
    // each finds the run-out lock before any of them starts the count again.
    const db = payload.db as unknown as {
      findOne: (args: { select?: object }) => Promise<unknown>
    }
    const read = db.findOne.bind(db)
    db.findOne = async (args) => {
      const value = await read(args)
      if (args.select && 'stepUpLockUntil' in args.select) {
        await new Promise((resolve) => setTimeout(resolve, 200))
      }
      return value
    }
    try {
      const statuses = await burst(
        'verifyPassword',
        () => PASSWORD,
        closing(id, cookie, {}),
      )

      expect(statuses.wrong).toEqual(COUNTED_THEN_TIMED)
      expect(statuses.right).toBe(TIMED)
    } finally {
      db.findOne = read
    }
  })

  it('is refused for a code to turn two-step off, which stays on', async () => {
    const { cookie: signedIn, id } = await member('off-burst')
    const { cookie, uri } = await addApp(signedIn)

    const statuses = await burst(
      'verifyTOTP',
      () => totpCode(uri),
      turningOff(cookie, { method: 'totp', password: PASSWORD }),
    )

    expect(statuses.wrong).toEqual(COUNTED_THEN_LOCKED)
    expect(statuses.right).toBe('429')
    expect(await stillOn(id)).toBe(true)
  })

  it('does not tell which password was right when turning two-step off without a code', async () => {
    const { cookie: signedIn, id } = await member('off-password-burst')
    const { cookie } = await addApp(signedIn)

    const statuses = await burst(
      'verifyPassword',
      () => PASSWORD,
      turningOff(cookie, {}),
    )

    expect(statuses.wrong).toEqual(COUNTED_THEN_LOCKED)
    expect(statuses.right).toBe('429')
    expect(await stillOn(id)).toBe(true)
  })
})

describe('a second-step code before a sensitive change', () => {
  /** The statuses closing the account, then turning two-step off, answer. */
  const bothAnswer = async (
    { cookie, id }: { cookie: string; id: number | string },
    body: () => Promise<{ code: string; method: string }>,
  ): Promise<number[]> => {
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/request-account-deletion',
    )!
    const person = await payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ payload })
    Object.assign(req, {
      data: { ...(await body()), password: PASSWORD },
      headers: new Headers({ cookie }),
      user: { ...person, collection: 'users' },
    })
    const closing = (await getAnswer(endpoint.handler(req))).status
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    const turningOff = await call(
      '/two-factor/disable',
      { ...(await body()), password: PASSWORD },
      cookie,
    )
    return [closing, turningOff.status]
  }

  /** Sends an emailed code to a signed-in account and reads it from the mail. */
  const emailedCode = async (email: string, cookie: string) => {
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    expect((await call('/two-factor/send-otp', {}, cookie)).status).toBe(200)
    return mailTo(email)
      .at(-1)!
      .text.match(/\b(\d{6})\b/)![1]!
  }

  it('is taken alike by closing the account and turning two-step off', async () => {
    const pasted = await member('pasted-code')
    const app = await addApp(pasted.cookie)
    expect(
      await bothAnswer({ cookie: app.cookie, id: pasted.id }, async () => ({
        code: ` ${totpCode(app.uri)} `,
        method: 'totp',
      })),
    ).toEqual([200, 200])

    await withTwoFactor({ emailAndTextFallback: true }, async () => {
      const mailed = await member('fallback-code')
      const { cookie } = await addApp(mailed.cookie)
      expect(
        await bothAnswer({ cookie, id: mailed.id }, async () => ({
          code: await emailedCode(mailed.email, cookie),
          method: 'otp',
        })),
      ).toEqual([200, 200])
    })

    // An app that was never confirmed is not a way to pass the check, and
    // the check does not confirm it.
    const half = await member('unconfirmed-app')
    const otp = await call(
      '/two-factor/enable',
      { method: 'otp', password: PASSWORD },
      half.cookie,
    )
    const cookie = getCookies(otp, half.cookie)
    const started = await call(
      '/two-factor/enable',
      { password: PASSWORD },
      cookie,
    )
    const { totpURI } = (await started.json()) as { totpURI: string }
    expect(
      await bothAnswer({ cookie, id: half.id }, async () => ({
        code: totpCode(totpURI),
        method: 'totp',
      })),
    ).toEqual([400, 400])
    const { totalDocs } = await payload.count({
      collection: 'twoFactors',
      overrideAccess: true,
      where: {
        and: [{ user: { equals: half.id } }, { verified: { equals: true } }],
      },
    })
    expect(totalDocs).toBe(0)
  })

  it('by email is refused to an account with an app, where the site keeps no fallback', async () => {
    const { cookie: signedIn, id } = await member('no-fallback')
    const { cookie } = await addApp(signedIn)
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    expect((await call('/two-factor/send-otp', {}, cookie)).status).toBe(403)
    expect(
      await bothAnswer({ cookie, id }, async () => ({
        code: '123456',
        method: 'otp',
      })),
    ).toEqual([400, 400])
  })
})

describe('a texted second-step code', () => {
  it('counts against the daily texts of the account, and goes by email once they are spent', async () => {
    const { cookie, email, id } = await member('texted-code')
    await call(
      '/two-factor/enable',
      { method: 'otp', password: PASSWORD },
      cookie,
    )
    await payload.db.updateOne({
      collection: 'users',
      data: {
        phoneNumber: '+13125550177',
        phoneNumberVerified: true,
        twoFactorOtpChannel: 'sms',
      },
      where: { id: { equals: id } },
    })
    const texts: string[] = []
    const site = payload as unknown as {
      sendSMS?: (message: { to: string }) => Promise<void>
    }
    site.sendSMS = async ({ to }) => {
      texts.push(to)
    }
    const key = `profile:phone-otp:${id}`
    const askCode = async () => {
      const pending = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      await call('/two-factor/send-otp', {}, getCookies(pending))
    }
    try {
      await askCode()
      expect(texts).toHaveLength(1)
      expect(
        ((await payload.kv.get(key)) as { count: number } | null)?.count,
      ).toBe(1)

      await payload.kv.set(key, { at: 0, count: 10, since: Date.now() })
      await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
      const mailed = mailTo(email).length
      await askCode()
      expect(texts).toHaveLength(1)
      expect(mailTo(email).length).toBe(mailed + 1)
    } finally {
      delete site.sendSMS
    }
  })

  it('goes by email when the text provider refuses it, and the failed text is not counted', async () => {
    const { cookie, email, id } = await member('refused-text')
    await call(
      '/two-factor/enable',
      { method: 'otp', password: PASSWORD },
      cookie,
    )
    await payload.db.updateOne({
      collection: 'users',
      data: {
        phoneNumber: '+13125550166',
        phoneNumberVerified: true,
        twoFactorOtpChannel: 'sms',
      },
      where: { id: { equals: id } },
    })
    const tried: string[] = []
    const site = payload as unknown as {
      sendSMS?: (message: { to: string }) => Promise<void>
    }
    site.sendSMS = async ({ to }) => {
      tried.push(to)
      throw new Error('The text provider is down.')
    }
    const key = `profile:phone-otp:${id}`
    try {
      const mailed = mailTo(email).length
      const pending = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
      const sent = await call('/two-factor/send-otp', {}, getCookies(pending))
      expect(sent.status).toBe(200)
      expect(tried).toEqual(['+13125550166'])
      expect.soft(mailTo(email).length).toBe(mailed + 1)
      expect
        .soft(
          ((await payload.kv.get(key)) as { count: number } | null)?.count ?? 0,
        )
        .toBe(0)
    } finally {
      delete site.sendSMS
    }
  })
})

describe('an emailed second-step code', () => {
  it('is answered as not sent when the mail provider refuses it', async () => {
    const { cookie, id } = await member('refused-mail')
    await call(
      '/two-factor/enable',
      { method: 'otp', password: PASSWORD },
      cookie,
    )
    // A deliverable domain, so the send reaches the provider.
    const email = `refused-mail-${Date.now().toString(36)}@real.tld`
    await payload.db.updateOne({
      collection: 'users',
      data: { email },
      where: { id: { equals: id } },
    })
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    const site = payload as unknown as { sendEmail: Payload['sendEmail'] }
    const send = site.sendEmail
    site.sendEmail = async () => {
      throw new Error('The mail provider is down.')
    }
    try {
      const sent = await call('/two-factor/send-otp', {}, getCookies(pending))
      expect(sent.status).toBe(502)
      expect(await sent.json()).toMatchObject({
        code: 'TWO_FACTOR_CODE_NOT_SENT',
      })
    } finally {
      site.sendEmail = send
    }
  })
})

describe('an account with a passkey and an app', () => {
  it('is offered both, passkey first, and its app code signs in', async () => {
    const { cookie, email, id } = await member('passkey-and-app')
    const { uri } = await addApp(cookie)
    await payload.create({
      collection: 'passkeys',
      data: {
        backedUp: false,
        counter: 0,
        credentialID: `both-${id}`,
        deviceType: 'singleDevice',
        publicKey: 'not-a-key',
        user: id,
      },
      overrideAccess: true,
    })
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await pending.json()).toMatchObject({
      twoFactorMethods: ['passkey', 'totp'],
    })
    expect(
      (await call('/two-factor/send-otp', {}, getCookies(pending))).status,
    ).toBe(403)
    const verified = await call(
      '/two-factor/verify-totp',
      { code: totpCode(uri) },
      getCookies(pending),
    )
    expect(verified.status).toBe(200)
  })
})

describe('an account whose second step is a passkey', () => {
  const addPasskey = (id: number | string, tag: string) =>
    payload.create({
      collection: 'passkeys',
      data: {
        backedUp: false,
        counter: 0,
        credentialID: `${tag}-${id}`,
        deviceType: 'singleDevice',
        publicKey: 'not-a-key',
        user: id,
      } as never,
      overrideAccess: true,
    })

  /** Whether two-step is on for the account, as its row says. */
  const twoStepOn = async (id: number | string) =>
    (
      (await payload.db.findOne({
        collection: 'users',
        select: { twoFactorEnabled: true },
        where: { id: { equals: id } },
      })) as { twoFactorEnabled?: boolean | null }
    ).twoFactorEnabled === true

  it('has two-step on from the moment the passkey is added, and still on once its last one is removed', async () => {
    const { cookie, email, id } = await member('passkey-counts')
    expect(await twoStepOn(id)).toBe(false)

    const first = await addPasskey(id, 'first')
    expect(await twoStepOn(id)).toBe(true)
    // The session the passkey was added in reads the field at once, and a
    // role that asks for two-step verification goes by what it reads.
    const session = (await (
      await call('/get-session', undefined, cookie)
    ).json()) as { user: { twoFactorEnabled: boolean } }
    expect(session.user.twoFactorEnabled).toBe(true)
    const second = await addPasskey(id, 'second')

    expect(
      (await call('/passkey/delete-passkey', { id: first.id }, cookie)).status,
    ).toBe(200)
    expect(await twoStepOn(id)).toBe(true)
    expect(
      (await call('/passkey/delete-passkey', { id: second.id }, cookie)).status,
    ).toBe(200)
    expect(await twoStepOn(id)).toBe(true)
    // With no passkey left the emailed code is the second step.
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await pending.json()).toMatchObject({ twoFactorMethods: ['otp'] })

    // Its owner turns two-step off, with the password and that code.
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    expect((await call('/two-factor/send-otp', {}, cookie)).status).toBe(200)
    const code = mailTo(email)
      .at(-1)!
      .text.match(/\b(\d{6})\b/)![1]!
    expect(
      (
        await call(
          '/two-factor/disable',
          { code, method: 'otp', password: PASSWORD },
          cookie,
        )
      ).status,
    ).toBe(200)
    expect(await twoStepOn(id)).toBe(false)
  })

  it('keeps the two-step its owner chose, when a passkey is added and removed', async () => {
    const { cookie: first, email, id } = await member('code-then-passkey')
    const enabled = await call(
      '/two-factor/enable',
      { method: 'otp', password: PASSWORD },
      first,
    )
    expect(enabled.status).toBe(200)
    // Turning two-step on gives the browser a new session cookie.
    const cookie = getCookies(enabled, first)
    expect(await twoStepOn(id)).toBe(true)

    const passkey = await addPasskey(id, 'comes-and-goes')
    expect(
      (await call('/passkey/delete-passkey', { id: passkey.id }, cookie))
        .status,
    ).toBe(200)
    expect(await twoStepOn(id)).toBe(true)
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await pending.json()).toMatchObject({ twoFactorMethods: ['otp'] })
  })

  it('has two-step on once another account with a passkey is merged into it', async () => {
    const survivor = await member('passkey-merge-stays')
    const loser = await member('passkey-merge-goes')
    await addPasskey(loser.id, 'merged')
    expect(await twoStepOn(survivor.id)).toBe(false)

    await mergeUsers({
      loserId: String(loser.id),
      payload,
      req: await createPayloadRequest({ payload }),
      survivorId: String(survivor.id),
    })
    expect(await twoStepOn(survivor.id)).toBe(true)
  })

  it('keeps two-step on when its app is turned off, and when its passkey is removed after it', async () => {
    const { email, id, ...signedIn } = await member('passkey-outlives-app')
    const { cookie, uri } = await addApp(signedIn.cookie)
    const passkey = await addPasskey(id, 'outlives')

    const turnedOff = await call(
      '/two-factor/disable',
      { code: totpCode(uri), password: PASSWORD },
      cookie,
    )
    expect(turnedOff.status).toBe(200)
    expect(mailTo(email).at(-1)?.subject).toBe(
      'The authenticator app was removed from your account',
    )
    expect(await twoStepOn(id)).toBe(true)
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await pending.json()).toMatchObject({
      twoFactorMethods: ['passkey'],
    })

    // Turning two-step off replaced the session.
    const removed = await call(
      '/passkey/delete-passkey',
      { id: passkey.id },
      getCookies(turnedOff, cookie),
    )
    expect(removed.status).toBe(200)
    expect(await twoStepOn(id)).toBe(true)
  })

  it('is refused turning two-step off, which its passkey keeps on, and may add an app', async () => {
    const { cookie, email, id } = await member('passkey-no-turn-off')
    await addPasskey(id, 'stays-on')

    const refused = await call(
      '/two-factor/disable',
      { password: PASSWORD },
      cookie,
    )
    expect(refused.status).toBe(400)
    expect(await refused.json()).toMatchObject({ code: 'TOTP_NOT_ENABLED' })
    expect(await twoStepOn(id)).toBe(true)

    await addApp(cookie)
    expect(await twoStepOn(id)).toBe(true)
    const pending = await call('/sign-in/email', { email, password: PASSWORD })
    expect(await pending.json()).toMatchObject({
      twoFactorMethods: ['passkey', 'totp'],
    })
  })

  it('keeps two-step on without its passkey where the site keeps it on for everyone', async () => {
    const { cookie, id } = await member('passkey-mandatory')
    const passkey = await addPasskey(id, 'mandatory')
    await withTwoFactor({ mode: 'mandatory' }, async () => {
      expect(
        (await call('/passkey/delete-passkey', { id: passkey.id }, cookie))
          .status,
      ).toBe(200)
      expect(await twoStepOn(id)).toBe(true)
    })
  })

  it('is asked for no code to close the account, having none to give', async () => {
    const { cookie, id } = await member('passkey-closes')
    await addPasskey(id, 'closes')
    const person = await payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
    })
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/request-account-deletion',
    )!
    const req = await createPayloadRequest({ payload })
    Object.assign(req, {
      data: { password: PASSWORD },
      headers: new Headers({ cookie }),
      user: { ...person, collection: 'users', twoFactorEnabled: true },
    })
    expect((await getAnswer(endpoint.handler(req))).status).toBe(200)
  })

  it('keeps two-step on when its last passkey is removed and an app is left', async () => {
    const { cookie, id } = await member('passkey-then-app')
    const passkey = await addPasskey(id, 'only')
    await addApp(cookie)

    await payload.delete({
      collection: 'passkeys',
      id: passkey.id,
      overrideAccess: true,
    })
    expect(await twoStepOn(id)).toBe(true)
  })

  it('is offered its passkey, then the emailed code, at a password sign-in where the site keeps the fallback', async () => {
    const { email, id } = await member('passkey-fallback')
    await addPasskey(id, 'only')

    await withTwoFactor({ emailAndTextFallback: true }, async () => {
      const signedIn = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      expect(await signedIn.json()).toMatchObject({
        twoFactorMethods: ['passkey', 'otp'],
      })
    })
  })
})

describe('the second steps of a pending sign-in', () => {
  const offered = async (cookie = '') => {
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
    const answer = await call('/two-factor/methods', undefined, cookie)
    expect(answer.status).toBe(200)
    return (await answer.json()) as { backupCodes: boolean; methods: string[] }
  }

  const storePasskey = (id: string) =>
    payload.create({
      collection: 'passkeys',
      data: {
        backedUp: false,
        counter: 0,
        credentialID: `methods-${id}`,
        deviceType: 'singleDevice',
        publicKey: 'not-a-key',
        user: id,
      },
      overrideAccess: true,
    })

  const pendingFor = async (email: string) =>
    getCookies(await call('/sign-in/email', { email, password: PASSWORD }))

  it('are none, with no backup codes, where no sign-in is pending', async () => {
    expect(await offered()).toEqual({ backupCodes: false, methods: [] })
    const { cookie } = await member('methods-signed-in')
    expect(await offered(cookie)).toEqual({ backupCodes: false, methods: [] })
  })

  it('are answered on every load of the page, past the three asks in ten seconds the code routes allow', async () => {
    const { cookie, email } = await member('methods-reloads')
    await addApp(cookie)
    const pending = await pendingFor(email)
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })

    const answers = []
    for (let load = 0; load < 6; load += 1) {
      answers.push(
        (await call('/two-factor/methods', undefined, pending)).status,
      )
    }
    expect(answers).toEqual([200, 200, 200, 200, 200, 200])
  })

  it('are the passkey alone for an account with a passkey, which has no backup codes', async () => {
    const { email, id } = await member('methods-passkey')
    await storePasskey(id)
    expect(await offered(await pendingFor(email))).toEqual({
      backupCodes: false,
      methods: ['passkey'],
    })
  })

  it('are the app, with its backup codes, for an account with an app', async () => {
    const { cookie, email } = await member('methods-app')
    await addApp(cookie)
    expect(await offered(await pendingFor(email))).toEqual({
      backupCodes: true,
      methods: ['totp'],
    })
  })

  it('are the passkey first, then the app, for an account with both', async () => {
    const { cookie, email, id } = await member('methods-both')
    await addApp(cookie)
    await storePasskey(id)
    expect(await offered(await pendingFor(email))).toEqual({
      backupCodes: true,
      methods: ['passkey', 'totp'],
    })
  })

  it('are the emailed code for an account with neither, where the site keeps two-step on for everyone', async () => {
    const { email } = await member('methods-emailed')
    await withTwoFactor({ mode: 'mandatory' }, async () => {
      expect(await offered(await pendingFor(email))).toEqual({
        backupCodes: false,
        methods: ['otp'],
      })
    })
  })
})

describe('replacing the app in mandatory mode', () => {
  it('takes the password and a current code, and leaves one secret: the new one', async () => {
    const { email, id, ...signedIn } = await member('replaces-app')
    const { cookie, uri } = await addApp(signedIn.cookie)
    await withTwoFactor({ mode: 'mandatory' }, async () => {
      const refused = await call(
        '/two-factor/enable',
        { password: PASSWORD },
        cookie,
      )
      expect(refused.status).toBe(400)
      expect((await refused.json()).code).toBe('TWO_FACTOR_CODE_NEEDED')

      const enabled = await call(
        '/two-factor/enable',
        { code: totpCode(uri), password: PASSWORD },
        cookie,
      )
      expect(enabled.status).toBe(200)
      const { totpURI } = (await enabled.json()) as { totpURI: string }
      expect(totpURI).not.toBe(uri)
      await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
      expect(
        (
          await call(
            '/two-factor/verify-totp',
            { code: totpCode(totpURI) },
            cookie,
          )
        ).status,
      ).toBe(200)

      const { totalDocs } = await payload.count({
        collection: 'twoFactors',
        overrideAccess: true,
        where: { user: { equals: id } },
      })
      expect(totalDocs).toBe(1)
      const pending = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      expect(
        (
          await call(
            '/two-factor/verify-totp',
            { code: totpCode(uri) },
            getCookies(pending),
          )
        ).status,
      ).not.toBe(200)
    })
  })
})

describe('the account page', () => {
  it('is told by /users/me whether the site keeps two-step on for everyone', async () => {
    const hooks = payload.collections.users!.config.hooks.afterMe ?? []
    const me = async () => {
      let response: unknown = {
        user: { email: 'me@example.test', id: 'none', twoFactorEnabled: false },
      }
      for (const hook of hooks) {
        response = await hook({ req: { payload }, response } as never)
      }
      return (response as { user: { twoFactorMandatory?: boolean } }).user
    }
    expect((await me()).twoFactorMandatory).toBe(false)
    await withTwoFactor({ mode: 'mandatory' }, async () => {
      expect((await me()).twoFactorMandatory).toBe(true)
    })
  })
})

describe('texted second-step codes asked in parallel', () => {
  it('are counted one after another, so the last of the day is sent once', async () => {
    const { cookie, email, id } = await member('parallel-codes')
    await call(
      '/two-factor/enable',
      { method: 'otp', password: PASSWORD },
      cookie,
    )
    await payload.db.updateOne({
      collection: 'users',
      data: {
        phoneNumber: '+13125550188',
        phoneNumberVerified: true,
        twoFactorOtpChannel: 'sms',
      },
      where: { id: { equals: id } },
    })
    const texts: string[] = []
    const site = payload as unknown as {
      sendSMS?: (message: { to: string }) => Promise<void>
    }
    site.sendSMS = async ({ to }) => {
      texts.push(to)
    }
    try {
      const pendings: string[] = []
      for (let each = 0; each < 3; each += 1) {
        pendings.push(
          getCookies(
            await call('/sign-in/email', { email, password: PASSWORD }),
          ),
        )
      }
      await payload.kv.set(`profile:phone-otp:${id}`, {
        at: 0,
        count: 9,
        since: Date.now(),
      })
      await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
      // A slow read of the count, so the three requests overlap on any
      // machine: unguarded, each reads nine and each sends.
      const kv = payload.kv as { get: (key: string) => Promise<unknown> }
      const read = kv.get.bind(kv)
      kv.get = async (key) => {
        const value = await read(key)
        await new Promise((resolve) => setTimeout(resolve, 200))
        return value
      }
      try {
        await Promise.all(
          pendings.map((pending) => call('/two-factor/send-otp', {}, pending)),
        )
      } finally {
        kv.get = read
      }
      expect(texts).toHaveLength(1)
    } finally {
      delete site.sendSMS
    }
  })
})

describe('the reset mail', () => {
  it("names the day the app can be removed in the reader's language", async () => {
    const { email, id, link } = await (async () => {
      const { cookie, email, id } = await member('reset-date')
      await addApp(cookie)
      const pending = await call('/sign-in/email', {
        email,
        password: PASSWORD,
      })
      await call('/two-factor/reset', {}, getCookies(pending))
      return { email, id, link: linkIn(email, RESET_PAGE) }
    })()
    expect(id).toBeTruthy()
    await call('/two-factor/reset', {
      token: link.searchParams.get('token'),
    })
    const text = mailTo(email).at(-1)?.text ?? ''
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/)
    expect(text).toMatch(/[A-Z][a-z]+ \d{1,2}, \d{4}/)
  })
})
