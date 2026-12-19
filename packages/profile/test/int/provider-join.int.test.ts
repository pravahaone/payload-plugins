import { mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apple } from 'better-auth/social-providers'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import { getPayload, type Payload } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'

import config from '../../dev/payload.config'
import { termsInForce } from '../../dev/terms-in-force'
import { deleteExpired } from '../../src/account/delete-expired'
import {
  getAuth,
  getSocialProviderDisableSignUp,
  getUnfinishedJoining,
} from '../../src/auth'
import { OPEN_TO_UNFINISHED } from '../../src/auth/joining'
import { mapAppleProfileToUser } from '../../src/auth/map-apple-profile-to-user'

/**
 * An account a provider press makes is unfinished until its owner accepts
 * the terms: it may finish, discard itself or sign out, and reaches nothing
 * else. The server decides this, so a press on the sign-in page, a press on
 * the sign-up page and an app's ID token all behave the same. No provider
 * is asked here: the test stands in for the provider's signature check and
 * its token endpoint, and the library reads the claims as it always does.
 */

const BASE = 'http://localhost:3000/api/auth'
const PASSWORD = 'provider-join-password-1'

let payload: Payload
let sink: string
/** The ID token the provider's token endpoint answers the next code with. */
let exchanged = ''

type Provider = {
  id: string
  options: { verifyIdToken?: () => Promise<boolean> }
  validateAuthorizationCode: () => Promise<{ idToken: string }>
}

beforeAll(async () => {
  payload = await getPayload({ config })
  termsInForce.current = { version: 'v1', versionId: 1 }
  sink = mkdtempSync(join(tmpdir(), 'provider-join-'))
  ;(getMessagingOptions(payload).mail as { sink?: string }).sink = sink
  const { socialProviders } = await getAuth(payload).$context
  // The dev config has only Google on; Apple is added as the plugin
  // builds it.
  socialProviders.push(
    apple({
      clientId: 'dev-client',
      clientSecret: 'dev-secret',
      disableSignUp: getSocialProviderDisableSignUp().apple,
      mapProfileToUser: mapAppleProfileToUser(() => payload),
    }),
  )
  for (const provider of socialProviders as unknown as Provider[]) {
    provider.options.verifyIdToken = () => Promise.resolve(true)
    provider.validateAuthorizationCode = () =>
      Promise.resolve({ idToken: exchanged })
  }
})

// Every request here comes from one client, which Better Auth counts.
beforeEach(async () => {
  await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
})

afterAll(async () => {
  termsInForce.current = null
  await payload.db.destroy?.()
})

const stamp = Date.now().toString(36)
let made = 0

/** A person a provider knows: its id for them, and the address it gives. */
const createPerson = () => {
  made += 1
  return {
    email: `provider-join-${stamp}-${made}@example.test`,
    sub: `provider-join-${stamp}-${made}`,
  }
}

const encode = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url')

/** An ID token with a person's claims, as Google would sign it. */
const getToken = ({ email, sub }: { email: string; sub: string }): string =>
  `${encode({ alg: 'RS256' })}.${encode({
    aud: 'dev-client',
    email,
    email_verified: true,
    iss: 'https://accounts.google.com',
    name: 'Provider Join',
    sub,
  })}.c2lnbmF0dXJl`

/** The cookies to send next: `given`, with those the response set. */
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
): Promise<Response> =>
  getAuth(payload).handler(
    new Request(`${BASE}${path}`, {
      ...(body ? { body: JSON.stringify(body) } : {}),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        ...(cookie ? { cookie } : {}),
      },
      method,
      redirect: 'manual',
    }),
  )

/** An app's sign-in with a provider's ID token; the session it is given. */
const pressWithToken = async (person: { email: string; sub: string }) => {
  const answer = await call('/sign-in/social', {
    idToken: { token: getToken(person) },
    provider: 'google',
  })
  expect(answer.status).toBe(200)
  return getCookies(answer)
}

/** A press in a browser that asks to go to `callbackURL`; where it lands. */
const pressInBrowser = async (
  person: { email: string; sub: string },
  callbackURL: string,
) => {
  const started = await call('/sign-in/social', {
    callbackURL,
    provider: 'google',
  })
  const { url } = (await started.json()) as { url: string }
  exchanged = getToken(person)
  return call(
    `/callback/google?code=code&state=${new URL(url).searchParams.get('state')}`,
    undefined,
    getCookies(started),
  )
}

type SessionUser = { id: number | string; joinUnfinished?: boolean }

const getSessionUser = async (cookie: string): Promise<null | SessionUser> =>
  (
    (await (await call('/get-session', undefined, cookie)).json()) as null | {
      user: SessionUser
    }
  )?.user ?? null

const getAccount = async (email: string) =>
  (await payload.findOne({
    collection: 'users',
    overrideAccess: true,
    where: { email: { equals: email } },
  })) as null | {
    id: number | string
    joinUnfinished?: boolean
    termsAcceptedAt?: null | string
    termsAcceptedVersion?: null | string
  }

/** The mail the sink holds for an address, oldest first. */
const mailTo = (to: string) =>
  readdirSync(sink)
    .sort()
    .map(
      (file) =>
        JSON.parse(readFileSync(join(sink, file), 'utf8')) as {
          subject: string
          text: string
          to: string
        },
    )
    .filter((mail) => mail.to === to)

/** The subjects of the mail the sink holds for an address. */
const subjectsTo = (to: string): string[] =>
  mailTo(to).map((mail) => mail.subject)

/**
 * Presses the button of the page the newest emailed sign-in link opens:
 * the link's own query, at Better Auth's route.
 */
const pressSignInLink = (to: string): Promise<Response> => {
  const link = new URL(
    mailTo(to)
      .reverse()
      .flatMap((mail) => mail.text.match(/https?:\/\/\S+/g) ?? [])
      .find((each) => each.includes('token='))!,
  )
  return call(`/magic-link/verify${link.search}`)
}

/** A member with a password and a confirmed address; their session. */
const createMember = async () => {
  const { email } = createPerson()
  await call('/sign-up/email', {
    acceptedTerms: true,
    email,
    name: 'Joined Before',
    password: PASSWORD,
  })
  const { id } = (await getAccount(email))!
  await payload.db.updateOne({
    collection: 'users',
    data: { emailVerified: true },
    where: { id: { equals: id } },
  })
  const signedIn = await call('/sign-in/email', { email, password: PASSWORD })
  return { cookie: getCookies(signedIn), email, id }
}

describe('an account a provider press makes', () => {
  it('is unfinished, with no terms accepted and no mail sent', async () => {
    const person = createPerson()
    const cookie = await pressWithToken(person)

    expect.soft((await getSessionUser(cookie))?.joinUnfinished).toBe(true)
    const account = await getAccount(person.email)
    expect.soft(account?.joinUnfinished).toBe(true)
    expect.soft(account?.termsAcceptedAt ?? null).toBeNull()
    expect.soft(subjectsTo(person.email)).toEqual([])
  })

  it('gets no mail when it is met again from another browser, however old it is', async () => {
    const person = createPerson()
    await pressWithToken(person)
    const account = await getAccount(person.email)
    await payload.db.updateOne({
      collection: 'users',
      data: { createdAt: new Date(Date.now() - 60 * 60 * 1000).toISOString() },
      where: { id: { equals: account!.id } },
    })

    await pressWithToken(person)
    expect(subjectsTo(person.email)).toEqual([])
  })

  it('is sent to the finish step by a press in a browser, wherever the press asked to go', async () => {
    const person = createPerson()
    const landed = await pressInBrowser(person, '/es/account')

    expect(landed.status).toBe(302)
    expect(landed.headers.get('location')).toBe(
      '/es/auth/finish-joining?redirectTo=%2Fes%2Faccount',
    )
    expect((await getAccount(person.email))?.joinUnfinished).toBe(true)
    // The person reaches the step signed in to the unfinished account.
    const arrived = await getSessionUser(getCookies(landed))
    expect(arrived?.joinUnfinished).toBe(true)
    expect(String(arrived?.id)).toBe(
      String((await getAccount(person.email))?.id),
    )

    // The same press again meets the same account, and the same step.
    const again = await pressInBrowser(person, 'http://localhost:3000/en/store')
    expect(again.headers.get('location')).toBe(
      '/en/auth/finish-joining?redirectTo=%2Fen%2Fstore',
    )
  })

  it('leaves a press by a member who joined before where it asked to go', async () => {
    const member = await createMember()
    const landed = await pressInBrowser(
      { email: member.email, sub: createPerson().sub },
      '/en/account',
    )

    expect(landed.status).toBe(302)
    expect(landed.headers.get('location')).toBe('/en/account')
    expect((await getAccount(member.email))?.joinUnfinished).toBeFalsy()
  })

  it('is mailed only what someone asks for by typing its address', async () => {
    const person = createPerson()
    const cookie = await pressWithToken(person)
    expect(subjectsTo(person.email)).toEqual([])

    await call('/sign-in/magic-link', {
      callbackURL: '/en/account',
      email: person.email,
    })
    await call('/email-otp/send-verification-otp', {
      email: person.email,
      type: 'sign-in',
    })
    await call('/request-password-reset', {
      email: person.email,
      redirectTo: '/en/login/reset-password',
    })
    const asked = subjectsTo(person.email)
    expect(asked).toEqual([
      'Your sign-in link',
      'Your sign-in code',
      'Reset your password',
    ])

    await call('/join/discard', {}, cookie)
    expect(subjectsTo(person.email)).toEqual(asked)
  })

  it('comes back to the same unfinished account when the provider is pressed again', async () => {
    const person = createPerson()
    const first = await getSessionUser(await pressWithToken(person))
    const second = await getSessionUser(await pressWithToken(person))

    expect(second?.id).toBe(first?.id)
    expect(second?.joinUnfinished).toBe(true)
  })

  it('is no signed-in user to Payload', async () => {
    const member = await createMember()
    const known = await payload.auth({
      headers: new Headers({ cookie: member.cookie }),
    })
    expect(known.user?.id).toBe(member.id)

    const cookie = await pressWithToken(createPerson())
    const unfinished = await payload.auth({
      headers: new Headers({ cookie }),
    })
    expect(unfinished.user).toBeNull()
  })

  it('is refused every auth endpoint that acts on the account', async () => {
    const cookie = await pressWithToken(createPerson())
    const doors: [path: string, body?: object][] = [
      ['/update-user', { name: 'Someone Else' }],
      ['/two-factor/enable', { password: PASSWORD }],
      ['/passkey/generate-register-options'],
      ['/link-social', { provider: 'google' }],
      ['/list-sessions'],
      ['/list-accounts'],
    ]
    const answers: [string, number, unknown][] = []
    for (const [path, body] of doors) {
      const answer = await call(path, body, cookie)
      const { code } = (await answer.json().catch(() => ({}))) as {
        code?: string
      }
      answers.push([path, answer.status, code])
    }

    expect(answers).toEqual(
      doors.map(([path]) => [path, 403, 'JOINING_UNFINISHED']),
    )
    // What it may still do: read its own session.
    expect((await getSessionUser(cookie))?.joinUnfinished).toBe(true)
  })

  it('may call only paths the auth server has, every way to sign in among them', () => {
    const api = getAuth(payload).api as unknown as Record<
      string,
      { path?: string }
    >
    const paths = new Set(Object.values(api).map(({ path }) => path))

    expect([...OPEN_TO_UNFINISHED].filter((path) => !paths.has(path))).toEqual(
      [],
    )
    // Sign-in by phone is not open: this app offers none.
    expect(
      [...paths].filter(
        (path) =>
          path?.startsWith('/sign-in/') && !OPEN_TO_UNFINISHED.has(path),
      ),
    ).toEqual(['/sign-in/phone-number'])
  })

  it('is refused the finish step without the terms', async () => {
    const person = createPerson()
    const cookie = await pressWithToken(person)

    const refused = await call('/join/finish', {}, cookie)
    expect(refused.status).toBe(400)
    expect((await getAccount(person.email))?.joinUnfinished).toBe(true)
  })

  it('is finished by accepting the terms, and is welcomed then', async () => {
    const person = createPerson()
    const cookie = await pressWithToken(person)

    const finished = await call('/join/finish', { acceptedTerms: true }, cookie)
    expect(finished.status).toBe(200)
    const account = await getAccount(person.email)
    expect(account?.joinUnfinished).toBe(false)
    expect(account?.termsAcceptedAt).toBeTruthy()
    expect(account?.termsAcceptedVersion).toBe('v1')
    const journal = await payload.find({
      collection: 'user-journal',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [
          { user: { equals: account!.id } },
          { event: { equals: 'terms-accepted' } },
        ],
      },
    })
    expect(journal.totalDocs).toBe(1)
    const { user } = await payload.auth({ headers: new Headers({ cookie }) })
    expect(user?.id).toBe(account?.id)
    expect(
      subjectsTo(person.email).filter((subject) =>
        subject.startsWith('Welcome to '),
      ),
    ).toHaveLength(1)
  })

  it('is discarded by its owner, and its address is free again', async () => {
    const person = createPerson()
    const cookie = await pressWithToken(person)

    const discarded = await call('/join/discard', {}, cookie)
    expect(discarded.status).toBe(200)
    expect(await getAccount(person.email)).toBeNull()
    expect(await getSessionUser(cookie)).toBeNull()
  })

  it('gives its provider to the account its owner signs in to and connects it from', async () => {
    const person = createPerson()
    await pressWithToken(person)
    const unfinished = await getAccount(person.email)
    const member = await createMember()

    const connected = await call(
      '/link-social',
      { idToken: { token: getToken(person) }, provider: 'google' },
      member.cookie,
    )
    expect(connected.status).toBe(200)
    const { docs } = await payload.find({
      collection: 'accounts',
      depth: 0,
      overrideAccess: true,
      where: { accountId: { equals: person.sub } },
    })
    expect(
      docs.map((account) => String((account as { user?: unknown }).user)),
    ).toEqual([String(member.id)])
    expect(
      await payload.count({
        collection: 'users',
        overrideAccess: true,
        where: { id: { equals: unfinished!.id } },
      }),
    ).toMatchObject({ totalDocs: 0 })
  })

  it('gives its provider to the member who connects it by a press in a browser', async () => {
    const person = createPerson()
    await pressWithToken(person)
    const unfinished = await getAccount(person.email)
    const member = await createMember()

    const started = await call(
      '/link-social',
      { callbackURL: '/en/account/security', provider: 'google' },
      member.cookie,
    )
    const { url } = (await started.json()) as { url: string }
    exchanged = getToken(person)
    const landed = await call(
      `/callback/google?code=code&state=${new URL(url).searchParams.get('state')}`,
      undefined,
      getCookies(started, member.cookie),
    )

    expect(landed.headers.get('location')).toBe('/en/account/security')
    const { docs } = await payload.find({
      collection: 'accounts',
      depth: 0,
      overrideAccess: true,
      where: { accountId: { equals: person.sub } },
    })
    expect(
      docs.map((account) => String((account as { user?: unknown }).user)),
    ).toEqual([String(member.id)])
    expect(
      await payload.count({
        collection: 'users',
        overrideAccess: true,
        where: { id: { equals: unfinished!.id } },
      }),
    ).toMatchObject({ totalDocs: 0 })
  })

  it('keeps a finished account whose provider another member tries to connect', async () => {
    const person = createPerson()
    await call(
      '/join/finish',
      { acceptedTerms: true },
      await pressWithToken(person),
    )
    const member = await createMember()

    const refused = await call(
      '/link-social',
      { idToken: { token: getToken(person) }, provider: 'google' },
      member.cookie,
    )
    expect(refused.status).toBe(409)
    expect(await getAccount(person.email)).not.toBeNull()
  })

  it('is replaced by a sign-up with a password for its address', async () => {
    const person = createPerson()
    await pressWithToken(person)
    const unfinished = await getAccount(person.email)

    const signedUp = await call('/sign-up/email', {
      acceptedTerms: true,
      email: person.email,
      name: 'Joined Again',
      password: PASSWORD,
    })
    expect(signedUp.status).toBe(200)
    const account = await getAccount(person.email)
    expect(account?.id).not.toBe(unfinished?.id)
    expect(account?.joinUnfinished).toBeFalsy()
    expect(account?.termsAcceptedAt).toBeTruthy()
    // The address is told to confirm itself, not that it has an account.
    expect(subjectsTo(person.email)).toEqual(['Verify your email'])
  })

  it('is kept when a sign-up for its address does not accept the terms', async () => {
    const person = createPerson()
    await pressWithToken(person)
    const unfinished = await getAccount(person.email)

    const refused = await call('/sign-up/email', {
      email: person.email,
      name: 'Joined Again',
      password: PASSWORD,
    })
    expect(refused.status).toBe(400)
    expect((await getAccount(person.email))?.id).toBe(unfinished?.id)
  })

  it('is sent to the finish step when its owner follows a sign-in link for its address', async () => {
    const person = createPerson()
    await pressWithToken(person)

    await call('/sign-in/magic-link', {
      callbackURL: '/en/account',
      email: person.email,
    })
    const opened = await pressSignInLink(person.email)

    expect(opened.status).toBe(302)
    expect(opened.headers.get('location')).toBe(
      '/en/auth/finish-joining?redirectTo=%2Fen%2Faccount',
    )
    expect((await getSessionUser(getCookies(opened)))?.joinUnfinished).toBe(
      true,
    )
  })

  it('is removed by the daily cleanup after seven days, and a finished account never is', async () => {
    const left = createPerson()
    const kept = createPerson()
    await pressWithToken(left)
    await call(
      '/join/finish',
      { acceptedTerms: true },
      await pressWithToken(kept),
    )

    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(Date.now() + 6 * 24 * 60 * 60 * 1000)
      await deleteExpired(payload)
      expect(await getAccount(left.email)).not.toBeNull()

      vi.setSystemTime(Date.now() + 2 * 24 * 60 * 60 * 1000)
      await deleteExpired(payload)
      expect(await getAccount(left.email)).toBeNull()
      expect(await getAccount(kept.email)).not.toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('says what the finish step shows, to that session alone', async () => {
    const person = createPerson()
    const cookie = await pressWithToken(person)

    // An app reads the mark from the session; a page asks the server.
    const session = (await (
      await call('/get-session', undefined, cookie)
    ).json()) as {
      user: { joinUnfinished?: boolean }
    }
    expect(session.user.joinUnfinished).toBe(true)
    expect(
      await getUnfinishedJoining(payload, new Headers({ cookie })),
    ).toEqual({ otherProviders: [], privateAddress: false, provider: 'google' })
    expect(await getUnfinishedJoining(payload, new Headers())).toBeNull()

    await call('/join/finish', { acceptedTerms: true }, cookie)
    expect(
      await getUnfinishedJoining(payload, new Headers({ cookie })),
    ).toBeNull()
  })
})

describe('an account Apple makes', () => {
  /** An ID token as Apple would sign it, with the claims given. */
  const getAppleToken = (claims: object): string =>
    `${encode({ alg: 'RS256' })}.${encode({
      aud: 'dev-client',
      email_verified: 'true',
      iss: 'https://appleid.apple.com',
      ...claims,
    })}.c2lnbmF0dXJl`

  const getName = async (email: string) =>
    (
      (await payload.findOne({
        collection: 'users',
        overrideAccess: true,
        where: { email: { equals: email } },
      })) as null | { name?: null | string }
    )?.name

  it('is unfinished like any other, and finishes the same way', async () => {
    const person = createPerson()
    const pressed = await call('/sign-in/social', {
      idToken: { token: getAppleToken(person) },
      provider: 'apple',
    })

    expect(pressed.status).toBe(200)
    expect((await getAccount(person.email))?.joinUnfinished).toBe(true)
    const finished = await call(
      '/join/finish',
      { acceptedTerms: true },
      getCookies(pressed),
    )
    expect(finished.status).toBe(200)
    expect((await getAccount(person.email))?.joinUnfinished).toBe(false)
  })

  it('keeps the name Apple posts with the first press alone', async () => {
    const person = createPerson()
    const started = await call('/sign-in/social', {
      callbackURL: '/en/account',
      provider: 'apple',
    })
    const { url } = (await started.json()) as { url: string }
    exchanged = getAppleToken(person)
    // Apple answers with a posted form, the name in its `user` field.
    const posted = await getAuth(payload).handler(
      new Request(`${BASE}/callback/apple`, {
        body: new URLSearchParams({
          code: 'code',
          state: new URL(url).searchParams.get('state')!,
          user: JSON.stringify({
            name: { firstName: 'Ada', lastName: 'Lovelace' },
          }),
        }),
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          cookie: getCookies(started),
          origin: 'https://appleid.apple.com',
        },
        method: 'POST',
        redirect: 'manual',
      }),
    )
    const hop = new URL(posted.headers.get('location')!)
    const landed = await call(
      `${hop.pathname.replace('/api/auth', '')}${hop.search}`,
      undefined,
      getCookies(posted, getCookies(started)),
    )

    expect(landed.headers.get('location')).toBe(
      '/en/auth/finish-joining?redirectTo=%2Fen%2Faccount',
    )
    expect(await getName(person.email)).toBe('Ada Lovelace')

    // A second press brings no name, and the first one's stays.
    await call('/sign-in/social', {
      idToken: { token: getAppleToken(person) },
      provider: 'apple',
    })
    expect(await getName(person.email)).toBe('Ada Lovelace')
  })

  it('tells the finish step that the address is kept private', async () => {
    const person = createPerson()
    const pressed = await call('/sign-in/social', {
      idToken: {
        token: getAppleToken({ ...person, is_private_email: 'true' }),
      },
      provider: 'apple',
    })

    expect(
      await getUnfinishedJoining(
        payload,
        new Headers({ cookie: getCookies(pressed) }),
      ),
    ).toEqual({
      otherProviders: ['google'],
      privateAddress: true,
      provider: 'apple',
    })
  })
})
