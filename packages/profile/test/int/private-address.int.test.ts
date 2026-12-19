import { apple } from 'better-auth/social-providers'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { getPayload, type Payload } from 'payload'

import config from '../../dev/payload.config'
import { getAuth } from '../../src/auth'
import { mapAppleProfileToUser } from '../../src/auth/map-apple-profile-to-user'

/**
 * The account records, on the row of the address, that the member keeps it
 * private: Apple's `is_private_email` claim decides, and where Apple sends
 * no claim, one of Apple's two relay domains does. An `icloud.com` address
 * is a person's own. The record goes when Apple is disconnected. No
 * provider is asked here: the test stands in for Apple's signature check,
 * and the library reads the claims as it always does.
 */

const BASE = 'http://localhost:3000/api/auth'
const PASSWORD = 'private-address-password-1'

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
  // The dev config has only Google on; Apple is added as the plugin
  // builds it, with the signature check answered here.
  const { socialProviders } = await getAuth(payload).$context
  socialProviders.push(
    apple({
      clientId: 'dev-client',
      clientSecret: 'dev-secret',
      mapProfileToUser: mapAppleProfileToUser(() => payload),
      verifyIdToken: () => Promise.resolve(true),
    }),
  )
})

// Every request here comes from one client, which Better Auth counts.
beforeEach(async () => {
  await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const stamp = Date.now().toString(36)
let made = 0

const encode = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url')

/** An ID token as Apple would sign it, with the claims given. */
const getToken = (claims: object): string =>
  `${encode({ alg: 'RS256' })}.${encode({
    aud: 'dev-client',
    email_verified: 'true',
    iss: 'https://appleid.apple.com',
    ...claims,
  })}.c2lnbmF0dXJl`

/** The cookies a response set, to send next. */
const getCookies = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((each) => each.split(';')[0]!)
    .join('; ')

const call = (path: string, body: object, cookie = ''): Promise<Response> =>
  getAuth(payload).handler(
    new Request(`${BASE}${path}`, {
      body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        ...(cookie ? { cookie } : {}),
      },
      method: 'POST',
    }),
  )

type AddressRow = {
  address: string
  isPrivateRelay?: boolean | null
  provider?: null | string
}

/**
 * A member with a confirmed address signs in with Apple, which names the
 * same address with the claims given; the address's row afterwards, and the
 * session.
 */
const signInWithApple = async (
  domain: string,
  claims: object = {},
  before?: (member: { id: number | string }) => Promise<void>,
) => {
  made += 1
  const email = `private-${stamp}-${made}@${domain}`
  await call('/sign-up/email', {
    acceptedTerms: true,
    email,
    name: 'Private Address',
    password: PASSWORD,
  })
  const member = (await payload.findOne({
    collection: 'users',
    overrideAccess: true,
    where: { email: { equals: email } },
  }))!
  await payload.db.updateOne({
    collection: 'users',
    data: { emailVerified: true },
    where: { id: { equals: member.id } },
  })
  await before?.(member)
  const sub = `private-${stamp}-${made}`
  const signedIn = await call('/sign-in/social', {
    idToken: { token: getToken({ email, sub, ...claims }) },
    provider: 'apple',
  })
  expect(signedIn.status).toBe(200)
  const getRow = async (): Promise<AddressRow | undefined> =>
    (
      (await payload.findByID({
        collection: 'users',
        depth: 0,
        id: member.id,
        overrideAccess: true,
      })) as { emails?: AddressRow[] }
    ).emails?.find((row) => row.address === email)
  return { cookie: getCookies(signedIn), email, getRow, member, sub }
}

describe('an address Apple names', () => {
  it('is recorded as private where the claim says so, whatever its domain', async () => {
    const { getRow } = await signInWithApple('example.test', {
      is_private_email: 'true',
    })
    const row = await getRow()

    expect(row?.provider).toBe('apple')
    expect(row?.isPrivateRelay).toBe(true)
  })

  it.each(['privaterelay.appleid.com', 'private.icloud.com'])(
    'is recorded as private on %s where Apple sends no claim',
    async (domain) => {
      const { getRow } = await signInWithApple(domain)
      const row = await getRow()

      expect(row?.provider).toBe('apple')
      expect(row?.isPrivateRelay).toBe(true)
    },
  )

  it('is not recorded as private on icloud.com, nor where the claim says it is not', async () => {
    const own = await signInWithApple('icloud.com')
    const named = await signInWithApple('privaterelay.appleid.com', {
      is_private_email: false,
    })

    expect((await own.getRow())?.isPrivateRelay ?? false).toBe(false)
    expect((await named.getRow())?.isPrivateRelay ?? false).toBe(false)
  })

  it('is no longer recorded as private once Apple is disconnected', async () => {
    const { cookie, getRow, sub } = await signInWithApple(
      'private.icloud.com',
      {
        is_private_email: true,
      },
    )
    expect((await getRow())?.isPrivateRelay).toBe(true)

    const linked = await payload.find({
      collection: 'accounts',
      depth: 0,
      overrideAccess: true,
      where: { accountId: { equals: sub } },
    })
    const disconnected = await call(
      '/unlink-account',
      { accountId: String(linked.docs[0]?.id) },
      cookie,
    )
    expect(disconnected.status).toBe(200)
    expect((await getRow())?.isPrivateRelay ?? false).toBe(false)
  })
})

describe('a member who joined with Google, on a site that turns Apple on later', () => {
  it('stays one account when Apple names the same address, with both providers on it', async () => {
    const { email, member } = await signInWithApple(
      'example.test',
      {},
      async ({ id }) => {
        await payload.create({
          collection: 'accounts',
          data: {
            accountId: `google-${stamp}-${made}`,
            providerId: 'google',
            user: id,
          } as never,
          overrideAccess: true,
        })
      },
    )

    const holders = await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      where: { email: { equals: email } },
    })
    expect(holders.docs.map(({ id }) => id)).toEqual([member.id])
    expect(
      (holders.docs[0] as { joinUnfinished?: boolean | null }).joinUnfinished ??
        false,
    ).toBe(false)

    const ways = await payload.find({
      collection: 'accounts',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      where: { user: { equals: member.id } },
    })
    expect(
      ways.docs.map((row) => (row as { providerId: string }).providerId).sort(),
    ).toEqual(['apple', 'credential', 'google'])
  })
})
