import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest'

import { getPayload, type Payload } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { createAuth } from '../../src/auth/better-auth.config'
import { buildNoAccountNoticeKey } from '../../src/auth/no-account-notice'
import { getProfileOptions } from '../../src/options'

/**
 * An address that is asked for and has no account is mailed that, with the
 * other ways its owner may have joined. The screen's answer is the same for
 * every address, the mail goes only for a request whose bot check the
 * server verified, never where the site has no bot check, and at most once
 * a day to an address.
 */

let payload: Payload
let sink: string
let verifier: Server
let auth: ReturnType<typeof createAuth>
let authWithoutBotCheck: ReturnType<typeof createAuth>

// The stand-in's port, which the machine picks: a fixed one may be taken.
let verifyPort = 0
const GOOD_TOKEN = 'a-token-the-stand-in-accepts'
const SUBJECT = 'We did not find an account for this address'

const stamp = Date.now().toString(36)
let made = 0
const createAddress = () => `no-account-${stamp}-${++made}@example.test`

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = mkdtempSync(join(tmpdir(), 'no-account-'))
  ;(getMessagingOptions(payload).mail as { sink?: string }).sink = sink

  // A stand-in for the bot check's verify service: one token passes.
  verifier = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk: Buffer) => (body += chunk.toString()))
    request.on('end', () => {
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ success: body.includes(GOOD_TOKEN) }))
    })
  })
  await new Promise<void>((resolve) => verifier.listen(0, '127.0.0.1', resolve))
  const address = verifier.address()
  verifyPort = typeof address === 'object' && address ? address.port : 0

  const options = getProfileOptions(payload)
  authWithoutBotCheck = createAuth(payload, () => Promise.resolve(null))
  options.captcha = {
    provider: 'cloudflare-turnstile',
    secretKey: 'a-secret-for-the-stand-in',
    siteVerifyURLOverride: `http://127.0.0.1:${verifyPort}/`,
  }
  auth = createAuth(payload, () => Promise.resolve(null))
})

// Every request here comes from one client, which Better Auth counts.
beforeEach(async () => {
  await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
})

afterEach(() => {
  getProfileOptions(payload).captcha = {
    provider: 'cloudflare-turnstile',
    secretKey: 'a-secret-for-the-stand-in',
    siteVerifyURLOverride: `http://127.0.0.1:${verifyPort}/`,
  }
})

afterAll(async () => {
  getProfileOptions(payload).captcha = undefined
  await new Promise((resolve) => verifier.close(resolve))
  await payload.db.destroy?.()
})

const call = (
  path: string,
  body: object,
  { token, using = auth }: { token?: string; using?: typeof auth } = {},
): Promise<Response> =>
  using.handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      body: JSON.stringify(body),
      headers: {
        'content-language': 'en',
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        ...(token ? { 'x-captcha-response': token } : {}),
      },
      method: 'POST',
    }),
  )

type Mail = { html: string; subject: string; text: string; to: string }

/** The messages the sink holds for an address, oldest first. */
const mailTo = (to: string): Mail[] =>
  readdirSync(sink)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')) as Mail)
    .filter((mail) => mail.to === to)

/** Waits until what is sent after an answer has had time to go. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 1500))

const createMember = async (): Promise<string> => {
  const email = createAddress()
  await payload.create({
    collection: 'users',
    data: { email, emailVerified: true, name: 'Known' } as never,
    overrideAccess: true,
  })
  return email
}

/** What a caller can see of an answer: status, headers and body. */
const describeAnswer = async (response: Response) => ({
  body: await response.text(),
  headers: [...response.headers.entries()]
    .filter(([name]) => name !== 'date')
    .sort(([a], [b]) => a.localeCompare(b)),
  status: response.status,
})

const ROUTES: { body: (email: string) => object; path: string }[] = [
  { body: (email) => ({ email }), path: '/which-address' },
  {
    body: (email) => ({ callbackURL: '/en/account', email }),
    path: '/sign-in/magic-link',
  },
  {
    body: (email) => ({ email, type: 'sign-in' }),
    path: '/email-otp/send-verification-otp',
  },
]

describe('the mail to an address with no account', () => {
  it.each(ROUTES)(
    'answers $path the same for a known and an unknown address',
    async ({ body, path }) => {
      const known = await createMember()
      const unknown = createAddress()
      const forKnown = await describeAnswer(
        await call(path, body(known), { token: GOOD_TOKEN }),
      )
      const forUnknown = await describeAnswer(
        await call(path, body(unknown), { token: GOOD_TOKEN }),
      )
      expect(forUnknown).toEqual(forKnown)
      expect(forUnknown.status).toBe(200)
    },
  )

  it.each(ROUTES)(
    'mails an unknown address asked through $path once, with real buttons',
    async ({ body, path }) => {
      // A site with no provider on: the mail has two buttons.
      const options = getProfileOptions(payload)
      const social = options.social
      options.social = {} as typeof social
      const unknown = createAddress()
      try {
        await call(path, body(unknown), { token: GOOD_TOKEN })
        await expect
          .poll(() => mailTo(unknown), { timeout: 30_000 })
          .toHaveLength(1)
      } finally {
        options.social = social
      }

      const [mail, ...more] = mailTo(unknown)
      expect(more).toEqual([])
      expect(mail?.subject).toBe(SUBJECT)
      expect(mail?.text).toContain(
        'We do not have an account under this address.',
      )
      expect(mail?.text).toContain(
        path === '/which-address'
          ? 'which email address their account uses'
          : `asked to sign in at`,
      )
      expect(mail?.text).toContain(
        'you may have joined another way, or with a different email address:',
      )
      // Each button is a link to a page of the site.
      const links = [...(mail?.html ?? '').matchAll(/<a[^>]+href="([^"]+)"/g)]
        .map((match) => match[1])
        .filter((href) => href?.includes('/login/'))
      expect(links).toEqual([
        expect.stringMatching(/\/en\/login\/sign-in$/),
        expect.stringMatching(/\/en\/login\/sign-up$/),
      ])
      expect(mail?.text).toContain('Sign in with another email address')
      expect(mail?.text).not.toContain('Sign in with Apple')
      expect(mail?.text).not.toContain('Sign in with Google')
      expect(mail?.text).not.toContain('chose to keep your email address')
      expect(mail?.text).toContain('Create an account')
      expect(mail?.text).toContain(
        'If you did not ask for this, do nothing. Nothing will change.',
      )
      // The footer does not say the address belongs to an account.
      expect(mail?.text).not.toContain('belongs to an account')

      // Asked again the same day, by any of the routes: nothing more.
      for (const route of ROUTES) {
        await call(route.path, route.body(unknown), { token: GOOD_TOKEN })
      }
      await settle()
      expect(mailTo(unknown)).toHaveLength(1)
    },
  )

  it('names each provider the site has on, and the private-address line with Apple', async () => {
    const options = getProfileOptions(payload)
    const social = options.social
    options.social = {
      apple: { clientId: 'apple-id', clientSecret: 'apple-secret' },
      google: { clientId: 'google-id', clientSecret: 'google-secret' },
    } as typeof social
    try {
      const unknown = createAddress()
      await call('/which-address', { email: unknown }, { token: GOOD_TOKEN })
      await expect
        .poll(() => mailTo(unknown), { timeout: 30_000 })
        .toHaveLength(1)
      const [mail] = mailTo(unknown)
      expect(mail?.text).toContain('Sign in with Apple')
      expect(mail?.text).toContain('Sign in with Google')
      expect(mail?.html.match(/\/en\/login\/sign-in"/g)).toHaveLength(3)
      expect(mail?.text).toContain(
        'If you joined with Apple and chose to keep your email address private, use Sign in with Apple.',
      )
    } finally {
      options.social = social
    }
  })

  it('sends nothing for a sign-in request that carries no bot check, and answers it as before', async () => {
    for (const { body, path } of ROUTES.slice(1)) {
      const unknown = createAddress()
      const response = await call(path, body(unknown))
      expect(response.status).toBe(200)
      await settle()
      expect(mailTo(unknown)).toEqual([])
    }
  })

  it('refuses a request whose bot check is missing or wrong, the same for every address', async () => {
    const known = await createMember()
    const unknown = createAddress()
    for (const { body, path } of ROUTES) {
      const answers = await Promise.all(
        [known, unknown].map(async (email) =>
          describeAnswer(
            await call(path, body(email), { token: 'a-wrong-token' }),
          ),
        ),
      )
      expect(answers[1]).toEqual(answers[0])
      expect(answers[0]?.status).toBeGreaterThanOrEqual(400)
    }
    expect(
      (await call('/which-address', { email: unknown })).status,
    ).toBeGreaterThanOrEqual(400)
    await settle()
    expect(mailTo(unknown)).toEqual([])
  })

  it('sends nothing where the site has no bot check', async () => {
    getProfileOptions(payload).captcha = undefined
    for (const { body, path } of ROUTES) {
      const unknown = createAddress()
      const response = await call(path, body(unknown), {
        token: GOOD_TOKEN,
        using: authWithoutBotCheck,
      })
      expect(response.status).toBe(200)
      await settle()
      expect(mailTo(unknown)).toEqual([])
    }
  })

  it('leaves an address that an account holds to its own mails', async () => {
    const known = await createMember()
    await call('/which-address', { email: known }, { token: GOOD_TOKEN })
    await expect.poll(() => mailTo(known), { timeout: 30_000 }).toHaveLength(1)
    await settle()
    expect(mailTo(known).map((mail) => mail.subject)).toEqual([
      'You have an account here',
    ])
  })

  it.each(ROUTES)(
    'leaves an account whose address is not confirmed yet alone, asked through $path',
    async ({ body, path }) => {
      const email = createAddress()
      await payload.create({
        collection: 'users',
        data: { email, emailVerified: false, name: 'Not Confirmed' } as never,
        overrideAccess: true,
      })

      await call(path, body(email), { token: GOOD_TOKEN })
      await settle()

      expect(mailTo(email).map((mail) => mail.subject)).not.toContain(SUBJECT)
    },
  )

  it('keeps the day by a key the address cannot be read from', async () => {
    const unknown = createAddress()
    const key = buildNoAccountNoticeKey(payload, unknown)
    expect(key).not.toContain(unknown)
    expect(key).not.toContain(unknown.split('@')[0])
    await call('/which-address', { email: unknown }, { token: GOOD_TOKEN })
    await expect
      .poll(() => payload.kv.get(key), { timeout: 30_000 })
      .toMatchObject({ at: expect.any(Number) })
  })
})
