import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { createPayloadRequest, getPayload, type Payload } from 'payload'

import { createToken, hashToken } from '@pravahaone/shared/payload'

import config from '../../dev/payload.config'
import { termsInForce } from '../../dev/terms-in-force'
import { mergeUsers } from '../../src/account/merge-users'
import { getAuth } from '../../src/auth'
import type { User } from '../../src/types'
import { getAnswer } from '../answer'

/**
 * A merge moves the other account's provider links and addresses to the
 * account that stays, so that account can hold two links to one provider.
 * Each link keeps the address it came with, each still signs in, one is
 * dropped by its own id, and the last one stays. An address is confirmed
 * where it has a row in `emails`, so only confirmed addresses move. No
 * provider is asked here: the test stands in for the provider's signature
 * check and its token endpoint.
 */

const BASE = 'http://localhost:3000/api/auth'

let payload: Payload
/** What the provider's token endpoint answers the next code with. */
let exchanged = ''

type Provider = {
  options: { verifyIdToken?: () => Promise<boolean> }
  validateAuthorizationCode: () => Promise<{
    accessToken: string
    idToken: string
  }>
}

beforeAll(async () => {
  payload = await getPayload({ config })
  termsInForce.current = { version: 'v1', versionId: 1 }
  const { socialProviders } = await getAuth(payload).$context
  for (const provider of socialProviders as unknown as Provider[]) {
    provider.options.verifyIdToken = () => Promise.resolve(true)
    provider.validateAuthorizationCode = () =>
      Promise.resolve({ accessToken: 'stand-in', idToken: exchanged })
  }
})

// Every request here comes from one client, which Better Auth counts.
const forgetRequests = () =>
  payload.db.deleteMany({ collection: 'rateLimits', where: {} })

beforeEach(forgetRequests)

afterAll(async () => {
  termsInForce.current = null
  await payload.db.destroy?.()
})

const stamp = Date.now().toString(36)
let made = 0

type Person = { email: string; sub: string }

/** A person a provider knows: its id for them, and the address it gives. */
const createPerson = (): Person => {
  made += 1
  return {
    email: `merge-links-${stamp}-${made}@example.test`,
    sub: `merge-links-${stamp}-${made}`,
  }
}

const encode = (value: object): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url')

/** An ID token with a person's claims, as Google would sign it. */
const getToken = ({ email, sub }: Person): string =>
  `${encode({ alg: 'RS256' })}.${encode({
    aud: 'dev-client',
    email,
    email_verified: true,
    iss: 'https://accounts.google.com',
    name: 'Merge Links',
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

const call = (path: string, body?: object, cookie = ''): Promise<Response> =>
  getAuth(payload).handler(
    new Request(`${BASE}${path}`, {
      ...(body ? { body: JSON.stringify(body) } : {}),
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost:3000',
        ...(cookie ? { cookie } : {}),
      },
      method: body ? 'POST' : 'GET',
      redirect: 'manual',
    }),
  )

/** A press in a browser, back from the provider: where it lands, signed in. */
const land = async (person: Person) => {
  await forgetRequests()
  const started = await call('/sign-in/social', {
    callbackURL: '/en/account',
    provider: 'google',
  })
  const { url } = (await started.json()) as { url: string }
  exchanged = getToken(person)
  const cookie = getCookies(started)
  const landed = await call(
    `/callback/google?code=code&state=${new URL(url).searchParams.get('state')}`,
    undefined,
    cookie,
  )
  return {
    cookie: getCookies(landed, cookie),
    location: landed.headers.get('location'),
  }
}

/** The session a press in a browser is given. */
const press = async (person: Person): Promise<string> =>
  (await land(person)).cookie

type SessionUser = { id: number | string; joinUnfinished?: boolean }

const getSessionUser = async (cookie: string): Promise<null | SessionUser> =>
  (
    (await (await call('/get-session', undefined, cookie)).json()) as null | {
      user: SessionUser
    }
  )?.user ?? null

type Link = { accountId: string; id: string; providerId: string }

/** What the account page is answered when it asks about a link. */
const getInfo = async (link: Link, cookie: string) => {
  const answer = await call(
    `/account-info?accountId=${link.id}`,
    undefined,
    cookie,
  )
  return {
    body: (await answer.json()) as { code?: string; user?: { email?: string } },
    status: answer.status,
  }
}

/** The address the provider gave a link, as the account page asks for it. */
const getAddressOf = async (link: Link, cookie: string) =>
  (await getInfo(link, cookie)).body.user?.email

/** The place of a person among those made here, from the provider's id. */
const getOrder = (sub: string) => Number(sub.split('-').at(-1))

/** The provider links the session's account holds, first made first. */
const getLinks = async (cookie: string): Promise<Link[]> =>
  ((await (await call('/list-accounts', undefined, cookie)).json()) as Link[])
    .filter((link) => link.providerId === 'google')
    .sort((a, b) => getOrder(a.accountId) - getOrder(b.accountId))

type EmailRow = {
  address: string
  isPrimary?: boolean | null
  linkedAccountId?: null | string
  provider?: null | string
}

const getUser = async (id: number | string) =>
  (await payload.findByID({
    collection: 'users',
    depth: 0,
    id,
    overrideAccess: true,
  })) as User & { emails?: EmailRow[]; emailVerified?: boolean | null }

const getRows = async (id: number | string): Promise<EmailRow[]> =>
  ((await getUser(id)).emails ?? []).map(
    ({ address, isPrimary, linkedAccountId, provider }) => ({
      address,
      isPrimary: Boolean(isPrimary),
      linkedAccountId: linkedAccountId ?? null,
      provider: provider ?? null,
    }),
  )

const countUsers = async (): Promise<number> =>
  (await payload.count({ collection: 'users', overrideAccess: true })).totalDocs

/** A member who joined through the provider and accepted the terms. */
const join = async (person: Person): Promise<number | string> => {
  const cookie = await press(person)
  const finished = await call('/join/finish', { acceptedTerms: true }, cookie)
  expect(finished.status).toBe(200)
  return (await getSessionUser(cookie))!.id
}

/** Two members of one provider, the second merged into the first. */
const mergeTwo = async () => {
  const kept = createPerson()
  const moved = createPerson()
  const id = await join(kept)
  const movedId = await join(moved)
  await mergeUsers({
    loserId: String(movedId),
    payload,
    req: await createPayloadRequest({ payload }),
    survivorId: String(id),
  })
  return { id, kept, moved }
}

describe('the address the account page names a provider link by', () => {
  it('is the one its provider gave, for each of two links', async () => {
    const { kept, moved } = await mergeTwo()
    const cookie = await press(kept)
    const links = await getLinks(cookie)

    expect(links.map((link) => link.accountId)).toEqual([kept.sub, moved.sub])
    expect(await getAddressOf(links[0]!, cookie)).toBe(kept.email)
    expect(await getAddressOf(links[1]!, cookie)).toBe(moved.email)
  })

  it('is named while the provider access has run out, and not where no access is stored', async () => {
    const { kept, moved } = await mergeTwo()
    const cookie = await press(kept)
    const links = await getLinks(cookie)
    const setAccess = (link: Link, data: Record<string, unknown>) =>
      payload.db.updateOne({
        collection: 'accounts',
        data: data as never,
        where: { id: { equals: link.id } },
      })

    // A provider's access lasts about an hour, and nothing here renews it.
    for (const link of links) {
      await setAccess(link, { accessTokenExpiresAt: new Date(0).toISOString() })
    }
    expect(await getAddressOf(links[0]!, cookie)).toBe(kept.email)
    expect(await getAddressOf(links[1]!, cookie)).toBe(moved.email)

    // Better Auth answers nothing about a link that stores no access, and
    // the page then shows the provider's own id for it.
    await setAccess(links[1]!, { accessToken: null })
    expect(await getInfo(links[1]!, cookie)).toMatchObject({
      body: { code: 'ACCESS_TOKEN_NOT_FOUND' },
      status: 400,
    })
    expect(await getAddressOf(links[0]!, cookie)).toBe(kept.email)
  })
})

describe('a provider address that is a second address of an account', () => {
  it('signs in to that account, and no account is made', async () => {
    const first = createPerson()
    const second = createPerson()
    const id = await join(first)
    // Confirmed, the account's own, and not its sign-in address.
    await payload.update({
      collection: 'users',
      data: {
        emails: [
          ...((await getUser(id)).emails ?? []),
          { address: second.email, isPrimary: false },
        ],
      } as never,
      id,
      overrideAccess: true,
    })
    const before = await countUsers()

    const cookie = await press(second)
    expect((await getSessionUser(cookie))?.id).toBe(id)
    expect(await countUsers()).toBe(before)
    expect((await getLinks(cookie)).map((link) => link.accountId)).toEqual([
      first.sub,
      second.sub,
    ])
  })
})

describe('an account that took in another of the same provider', () => {
  it('holds both links, each tied to the address it came with', async () => {
    const { id, kept, moved } = await mergeTwo()
    const cookie = await press(kept)
    const links = await getLinks(cookie)

    expect(links.map((link) => link.accountId)).toEqual([kept.sub, moved.sub])
    expect(await getRows(id)).toEqual([
      {
        address: kept.email,
        isPrimary: true,
        linkedAccountId: links[0]!.id,
        provider: 'google',
      },
      {
        address: moved.email,
        isPrimary: false,
        linkedAccountId: links[1]!.id,
        provider: 'google',
      },
    ])
  })

  it('is what either identity signs in to, and no account is made', async () => {
    const { id, kept, moved } = await mergeTwo()
    const before = await countUsers()

    for (const person of [moved, kept]) {
      const { cookie, location } = await land(person)
      // Not the finish step of joining: the place the press asked for.
      expect(location).toBe('/en/account')
      const user = await getSessionUser(cookie)
      expect(String(user?.id)).toBe(String(id))
      expect(user?.joinUnfinished).toBeFalsy()
    }
    expect(await countUsers()).toBe(before)
    expect(
      await payload.count({
        collection: 'users',
        overrideAccess: true,
        where: { email: { equals: moved.email } },
      }),
    ).toMatchObject({ totalDocs: 0 })
  })

  it('drops the link whose id is sent, and keeps the other', async () => {
    const { id, kept, moved } = await mergeTwo()
    const cookie = await press(kept)
    const [own, taken] = await getLinks(cookie)

    const dropped = await call(
      '/unlink-account',
      { accountId: taken!.id },
      cookie,
    )
    expect(dropped.status).toBe(200)

    expect(await getLinks(cookie)).toEqual([own])
    // The address stays, as an address with no provider behind it.
    expect(await getRows(id)).toEqual([
      expect.objectContaining({
        address: kept.email,
        linkedAccountId: own!.id,
      }),
      {
        address: moved.email,
        isPrimary: false,
        linkedAccountId: null,
        provider: null,
      },
    ])
  })

  it('may drop one link while the other stands, and never the last', async () => {
    const { kept, moved } = await mergeTwo()
    // The moved identity's own session drops the link the account began with.
    const cookie = await press(moved)
    const [first, second] = await getLinks(cookie)

    const one = await call('/unlink-account', { accountId: first!.id }, cookie)
    expect(one.status).toBe(200)
    const last = await call(
      '/unlink-account',
      { accountId: second!.id },
      cookie,
    )
    expect(last.status).toBe(400)
    expect(await last.json()).toMatchObject({
      code: 'FAILED_TO_UNLINK_LAST_ACCOUNT',
    })
    expect((await getLinks(cookie)).map((link) => link.accountId)).toEqual([
      moved.sub,
    ])
    expect(kept.sub).toBe(first!.accountId)
  })

  it('loses the moved link with its address, and keeps its own', async () => {
    const { id, kept, moved } = await mergeTwo()
    const cookie = await press(kept)
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/remove-email',
    )!
    const req = await createPayloadRequest({ payload })
    Object.assign(req, {
      data: { address: moved.email },
      headers: new Headers({ cookie }),
      user: { ...(await getUser(id)), collection: 'users' },
    })

    const removed = await getAnswer(endpoint.handler(req))
    expect(removed.status).toBe(200)

    expect((await getLinks(cookie)).map((link) => link.accountId)).toEqual([
      kept.sub,
    ])
    expect((await getRows(id)).map((row) => row.address)).toEqual([kept.email])
  })
})

describe('the addresses a merge moves', () => {
  /** A member with a password, whose address is confirmed or not. */
  const createMember = async (name: string, emailVerified: boolean) => {
    made += 1
    const email = `merge-links-${stamp}-${made}-${name}@example.test`
    const { id } = await payload.create({
      collection: 'users',
      data: {
        email,
        emailVerified,
        name,
        password: 'merge-links-password-1',
      } as never,
      overrideAccess: true,
    })
    return { email, id }
  }

  const merge = async (
    stays: { id: number | string },
    goes: { id: number | string },
  ) =>
    mergeUsers({
      loserId: String(goes.id),
      payload,
      req: await createPayloadRequest({ payload }),
      survivorId: String(stays.id),
    })

  it.each([
    { kept: true, moved: true },
    { kept: true, moved: false },
    { kept: false, moved: true },
  ])(
    'are the confirmed ones and no other: staying $kept, moved $moved',
    async ({ kept, moved }) => {
      const stays = await createMember('stays', kept)
      const goes = await createMember('goes', moved)

      await merge(stays, goes)

      // The account that stays is as confirmed as it was, at its own address.
      const user = await getUser(stays.id)
      expect(user.email).toBe(stays.email)
      expect(Boolean(user.emailVerified)).toBe(kept)
      // A row is a confirmed address. One never confirmed has none to move.
      expect(await getRows(stays.id)).toEqual([
        ...(kept
          ? [expect.objectContaining({ address: stays.email, isPrimary: true })]
          : []),
        ...(moved
          ? [expect.objectContaining({ address: goes.email, isPrimary: false })]
          : []),
      ])
    },
  )

  it('leave one that still waited for its link unconfirmed, and end its link', async () => {
    const stays = await createMember('stays', true)
    const goes = await createMember('goes', true)
    const address = `merge-links-${stamp}-waiting@example.test`
    const token = createToken()
    await payload.create({
      collection: 'pending-email-links',
      data: {
        address,
        owner: goes.id,
        tokenExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        tokenHash: hashToken(token),
      } as never,
      overrideAccess: true,
    })

    await merge(stays, goes)

    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/confirm-add-email',
    )!
    const req = await createPayloadRequest({ payload })
    Object.assign(req, { data: { token } })
    const confirmed = await getAnswer(endpoint.handler(req))

    expect(confirmed.status).toBe(400)
    expect((await getRows(stays.id)).map((row) => row.address)).toEqual([
      stays.email,
      goes.email,
    ])
    expect(
      await payload.count({
        collection: 'pending-email-links',
        overrideAccess: true,
        where: { address: { equals: address } },
      }),
    ).toMatchObject({ totalDocs: 0 })
  })

  describe('and the link mailed to the account that stays', () => {
    /** A request to merge `goes` into `stays`, and each side's link. */
    const ask = async (
      stays: { email: string; id: number | string },
      goes: { email: string; id: number | string },
    ) => {
      const links = { goes: createToken(), stays: createToken() }
      const later = new Date(Date.now() + 3_600_000).toISOString()
      const { id } = await payload.create({
        collection: 'user-merge-requests',
        data: {
          loser: goes.id,
          loserEmailSnapshot: goes.email,
          loserTokenExpiresAt: later,
          loserTokenHash: hashToken(links.goes),
          status: 'pending',
          survivor: stays.id,
          survivorEmailSnapshot: stays.email,
          survivorTokenExpiresAt: later,
          survivorTokenHash: hashToken(links.stays),
        } as never,
        overrideAccess: true,
      })
      const take = async (token: string) => {
        const endpoint = (
          payload.collections['user-merge-requests']!.config.endpoints || []
        ).find((candidate) => candidate.path === '/:id/confirm')!
        const req = await createPayloadRequest({ payload })
        Object.assign(req, { data: { token }, routeParams: { id }, user: null })
        return (await getAnswer(endpoint.handler(req))).status
      }
      return { links, take }
    }

    it('confirms its sign-in address, which the other link does not', async () => {
      const stays = await createMember('stays', false)
      const goes = await createMember('goes', true)
      const { links, take } = await ask(stays, goes)

      // The other account's link proves another mailbox.
      expect(await take(links.goes)).toBe(200)
      expect(Boolean((await getUser(stays.id)).emailVerified)).toBe(false)
      expect(await getRows(stays.id)).toEqual([])

      expect(await take(links.stays)).toBe(200)
      expect((await getUser(stays.id)).emailVerified).toBe(true)

      await merge(stays, goes)
      expect(await getRows(stays.id)).toEqual([
        expect.objectContaining({ address: stays.email, isPrimary: true }),
        expect.objectContaining({ address: goes.email, isPrimary: false }),
      ])
    })

    it('confirms nothing once the account signs in with another address', async () => {
      const stays = await createMember('stays', false)
      const goes = await createMember('goes', true)
      const { links, take } = await ask(stays, goes)
      const moved = `merge-links-${stamp}-moved@example.test`
      await payload.update({
        collection: 'users',
        data: { email: moved } as never,
        id: stays.id,
        overrideAccess: true,
      })

      expect(await take(links.stays)).toBe(200)
      const user = await getUser(stays.id)
      expect(user.email).toBe(moved)
      expect(Boolean(user.emailVerified)).toBe(false)
      expect(await getRows(stays.id)).toEqual([])
    })

    it('is taken, and confirms nothing, where another account holds the address', async () => {
      const stays = await createMember('stays', false)
      const goes = await createMember('goes', true)
      // An address is one account's once confirmed: here the other's.
      await payload.update({
        collection: 'users',
        data: {
          emails: [
            { address: goes.email, isPrimary: true },
            { address: stays.email, isPrimary: false },
          ],
        } as never,
        id: goes.id,
        overrideAccess: true,
      })
      const { links, take } = await ask(stays, goes)

      expect(await take(links.stays)).toBe(200)
      expect(Boolean((await getUser(stays.id)).emailVerified)).toBe(false)
      expect(await getRows(stays.id)).toEqual([])
      expect((await getRows(goes.id)).map((row) => row.address)).toEqual([
        goes.email,
        stays.email,
      ])
    })
  })
})
