import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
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
  vi,
} from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { eraseAccount } from '../../src/account/erase-account'
import { getAuth } from '../../src/auth'
import { buildMailTurnKeys } from '../../src/auth/mail-turn'

/**
 * A visitor who knows an address cannot fill its mailbox: each mail a
 * visitor can have sent to an account goes at most once a minute, every
 * request is answered alike, and what was sent first keeps working.
 */

let payload: Payload
let sink: string

beforeAll(async () => {
  payload = await getPayload({ config })
  sink = mkdtempSync(join(tmpdir(), 'mail-turn-'))
  ;(getMessagingOptions(payload).mail as { sink?: string }).sink = sink
})

// Every request here comes from one client, which Better Auth counts.
beforeEach(async () => {
  await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
})

afterEach(() => {
  vi.useRealTimers()
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = Date.now().toString(36)
let made = 0
const createAddress = () => `mail-turn-${stamp}-${++made}@example.test`

const call = (path: string, body: object): Promise<Response> =>
  getAuth(payload).handler(
    new Request(`http://localhost:3000/api/auth${path}`, {
      body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
      },
      method: 'POST',
    }),
  )

/** The messages the sink holds for an address, oldest first. */
const mailTo = (to: string): { subject: string; text: string }[] =>
  readdirSync(sink)
    .sort()
    .map((file) => JSON.parse(readFileSync(join(sink, file), 'utf8')))
    .filter((mail) => mail.to === to)

/** The newest six-digit code mailed to an address. */
const codeIn = (to: string): string =>
  mailTo(to)
    .map((mail) => mail.text.match(/\b\d{6}\b/)?.[0])
    .filter(Boolean)
    .at(-1)!

const signUp = (email: string) =>
  call('/sign-up/email', {
    acceptedTerms: true,
    email,
    name: 'Mail Turn',
    password: 'mail-turn-password-1',
  })

/** An account a visitor made, its address verified. */
const createAccount = async (): Promise<string> => {
  const email = createAddress()
  expect((await signUp(email)).status).toBe(200)
  await payload.update({
    collection: 'users',
    data: { emailVerified: true },
    overrideAccess: true,
    where: { email: { equals: email } },
  })
  return email
}

/** Sends the same request twice; returns both answers' status and body. */
const callTwice = async (path: string, body: object) => {
  const answers = []
  for (const _ of [1, 2]) {
    const response = await call(path, body)
    answers.push({ body: await response.text(), status: response.status })
  }
  return answers
}

/** Moves the clock a minute and a second on, as the next request sees it. */
const passMinute = () => {
  vi.useFakeTimers({ now: Date.now() + 61_000, toFake: ['Date'] })
}

describe('a mail a visitor asks for', () => {
  it('sends a reset link once a minute, and answers each request alike', async () => {
    const email = await createAccount()
    const before = mailTo(email).length

    const [first, second] = await callTwice('/request-password-reset', {
      email,
      redirectTo: '/',
    })

    expect(first!.status).toBe(200)
    expect(second).toEqual(first)
    expect(mailTo(email)).toHaveLength(before + 1)
  })

  it('sends a code once a minute, and the first code still signs in', async () => {
    const email = await createAccount()
    const before = mailTo(email).length

    const first = await call('/email-otp/send-verification-otp', {
      email,
      type: 'sign-in',
    })
    const code = codeIn(email)
    const second = await call('/email-otp/send-verification-otp', {
      email,
      type: 'sign-in',
    })

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(await second.json()).toEqual(await first.json())
    expect(mailTo(email)).toHaveLength(before + 1)
    const signedIn = await call('/sign-in/email-otp', { email, otp: code })
    expect(signedIn.status).toBe(200)
  })

  it('sends a reset code once a minute on each of its routes together', async () => {
    const email = await createAccount()
    const before = mailTo(email).length

    await call('/email-otp/request-password-reset', { email })
    const code = codeIn(email)
    await call('/forget-password/email-otp', { email })
    await call('/email-otp/send-verification-otp', {
      email,
      type: 'forget-password',
    })

    expect(mailTo(email)).toHaveLength(before + 1)
    const checked = await call('/email-otp/check-verification-otp', {
      email,
      otp: code,
      type: 'forget-password',
    })
    expect(checked.status).toBe(200)
  })

  it('answers a code request for an address with no account as one for an address with one', async () => {
    const email = await createAccount()
    await call('/email-otp/send-verification-otp', { email, type: 'sign-in' })

    const held = await call('/email-otp/send-verification-otp', {
      email,
      type: 'sign-in',
    })
    const nobody = await call('/email-otp/send-verification-otp', {
      email: createAddress(),
      type: 'sign-in',
    })

    expect(held.status).toBe(nobody.status)
    expect(await held.json()).toEqual(await nobody.json())
    expect([...held.headers.keys()].sort()).toEqual(
      [...nobody.headers.keys()].sort(),
    )
  })

  it('sends a new code once the minute is over', async () => {
    const email = await createAccount()
    await call('/email-otp/send-verification-otp', { email, type: 'sign-in' })
    const first = codeIn(email)
    const before = mailTo(email).length

    passMinute()
    await call('/email-otp/send-verification-otp', { email, type: 'sign-in' })

    expect(mailTo(email)).toHaveLength(before + 1)
    expect(codeIn(email)).not.toBe(first)
  })

  it('sends a sign-in link once a minute', async () => {
    const email = await createAccount()
    const before = mailTo(email).length

    const [first, second] = await callTwice('/sign-in/magic-link', {
      callbackURL: '/',
      email,
    })

    expect(first!.status).toBe(200)
    expect(second).toEqual(first)
    expect(mailTo(email)).toHaveLength(before + 1)
  })

  it('tells an owner once a minute that their address was signed up with', async () => {
    const email = await createAccount()
    const before = mailTo(email).length

    expect((await signUp(email)).status).toBe(200)
    expect((await signUp(email)).status).toBe(200)

    expect(mailTo(email)).toHaveLength(before + 1)
  })

  it('sends a verification link once a minute to a visitor, and whenever staff ask', async () => {
    const email = createAddress()
    await signUp(email)
    const before = mailTo(email).length

    const resent = await call('/send-verification-email', { email })
    expect(resent.status).toBe(200)
    expect(mailTo(email)).toHaveLength(before)

    await getAuth(payload).api.sendVerificationEmail({ body: { email } })
    expect(mailTo(email)).toHaveLength(before + 1)
  })

  it("forgets the account's turns when the account is erased", async () => {
    const email = await createAccount()
    await call('/request-password-reset', { email, redirectTo: '/' })
    await call('/email-otp/send-verification-otp', { email, type: 'sign-in' })
    const { id } = (await payload.findOne({
      collection: 'users',
      overrideAccess: true,
      where: { email: { equals: email } },
    })) as { id: number | string }
    const kept = async () =>
      (
        await Promise.all(
          buildMailTurnKeys(id).map((key) => payload.kv.get(key)),
        )
      ).filter(Boolean)
    expect(await kept()).toHaveLength(3)

    await eraseAccount({
      id,
      payload,
      req: await createPayloadRequest({ payload }),
    })

    expect(await kept()).toHaveLength(0)
  })
})

describe('a memorial account', () => {
  /** An account whose owner has died, as staff mark it. */
  const createMemorial = async (): Promise<string> => {
    const email = await createAccount()
    await payload.update({
      collection: 'users',
      data: { memorializedAt: new Date().toISOString() } as never,
      overrideAccess: true,
      where: { email: { equals: email } },
    })
    return email
  }

  it.each([
    {
      body: (email: string) => ({ callbackURL: '/en/account', email }),
      path: '/sign-in/magic-link',
    },
    {
      body: (email: string) => ({ email, type: 'sign-in' }),
      path: '/email-otp/send-verification-otp',
    },
    {
      body: (email: string) => ({ email, redirectTo: '/' }),
      path: '/request-password-reset',
    },
    {
      body: (email: string) => ({ email }),
      path: '/email-otp/request-password-reset',
    },
  ])(
    'is mailed nothing asked through $path, and is answered as any account',
    async ({ body, path }) => {
      const other = await createAccount()
      const memorial = await createMemorial()
      const before = mailTo(memorial).length

      const forOther = await call(path, body(other))
      const forMemorial = await call(path, body(memorial))

      expect(forMemorial.status).toBe(forOther.status)
      expect(await forMemorial.text()).toBe(await forOther.text())
      expect(mailTo(memorial)).toHaveLength(before)
    },
  )
})
