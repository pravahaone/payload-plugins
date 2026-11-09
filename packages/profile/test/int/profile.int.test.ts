import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  createPayloadRequest,
  getPayload,
  initTransaction,
  killTransaction,
  type Payload,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import {
  issueAccountDeletionToken,
  releaseExpiredEmailClaim,
  updateEmailRows,
} from '../../src/account'
import { validateUserInfo } from '../../src/account/email-claim'
import { mergeUsers } from '../../src/account/merge-users'
import { authOf } from '../../src/auth'
import { preferredLocaleOf } from '../../src/email/context'

/**
 * The plugin in a site that is not Pravaha, against a real database: what
 * `profilePlugin()` installs and how an account behaves. Its staff are the
 * site's accounts at its own domain.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getPayload({ config })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

const PROFILE_COLLECTIONS = [
  'pending-email-links',
  'user-documents',
  'user-journal',
  'user-merge-requests',
  'user-notes',
] as const

describe('profile()', () => {
  it('installs its collections, unversioned', () => {
    for (const slug of PROFILE_COLLECTIONS) {
      expect(payload.collections[slug], slug).toBeDefined()
      expect(payload.collections[slug]!.config.versions, slug).toBeFalsy()
    }
  })

  it('extends the users base with identity, contact and lifecycle fields', () => {
    const names = payload.collections
      .users!.config.fields.map((field) =>
        fieldAffectsData(field) ? field.name : '',
      )
      .filter(Boolean)
    expect(names).toEqual(
      expect.arrayContaining([
        'emails',
        'phones',
        'addresses',
        'birthdate',
        'relationships',
        'memorializedAt',
        'erasedAt',
        'deletionRequestedAt',
        'twoFactorEnabled',
      ]),
    )
    expect(payload.collections.users!.config.versions).toBeFalsy()
  })

  it('adds the account endpoints to the users collection', () => {
    const endpoints = payload.collections.users!.config.endpoints
    const paths = (Array.isArray(endpoints) ? endpoints : []).map(
      (endpoint) => `${endpoint.method.toUpperCase()} ${endpoint.path}`,
    )
    expect(paths).toEqual(
      expect.arrayContaining([
        'POST /request-add-email',
        'POST /:id/erase',
        'POST /:id/memorialize',
      ]),
    )
  })
})

describe('users', () => {
  it('composes a display name from the name parts on save', async () => {
    const user = await payload.create({
      collection: 'users',
      data: {
        email: `int-${Date.now()}@example.org`,
        password: 'int-test-password-1',
        givenName: 'Ada',
        familyName: 'Lovelace',
      } as never,
      overrideAccess: true,
    })
    expect((user as { name?: string }).name).toBe('Ada Lovelace')
  })

  it('keeps a first or a last name once the account has one, and lets the erase path clear both', async () => {
    const stamp = Date.now()
    const nameless = await payload.create({
      collection: 'users',
      data: {
        email: `int-nameless-${stamp}@example.org`,
        name: 'From a provider',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    // An account that never had a part may still be written.
    await payload.update({
      collection: 'users',
      data: { timezone: 'Europe/London' } as never,
      id: nameless.id,
      overrideAccess: true,
    })

    const named = await payload.create({
      collection: 'users',
      data: {
        email: `int-named-${stamp}@example.org`,
        familyName: 'Lovelace',
        givenName: 'Ada',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const update = (data: Record<string, unknown>) =>
      payload.update({
        collection: 'users',
        data: data as never,
        id: named.id,
        overrideAccess: true,
      })

    // One part may go, and a write that names neither leaves them.
    await update({ familyName: null })
    await update({ timezone: 'Europe/London' })
    await expect(update({ givenName: '  ' })).rejects.toThrow(
      /first or a last name/,
    )

    const erased = await update({
      erasedAt: new Date().toISOString(),
      givenName: null,
      name: 'Erased user',
    })
    expect((erased as { givenName?: null | string }).givenName ?? null).toBe(
      null,
    )
  })

  it("stores a phone as E.164 with the number's parts beside it, on create and on update", async () => {
    type Phone = { country?: string; ext?: string; nationalNumber?: string }
    const line = String(Date.now() % 100).padStart(2, '0')
    const user = await payload.create({
      collection: 'users',
      data: {
        email: `int-phone-${Date.now()}@example.org`,
        password: 'int-test-password-1',
        phones: [{ number: `(312) 555-01${line} ext. 12` }],
      } as never,
      overrideAccess: true,
    })
    const [created] = (user as { phones: (Phone & { id: string })[] }).phones
    expect(created).toMatchObject({
      country: 'US',
      ext: '12',
      nationalNumber: `31255501${line}`,
      number: `+131255501${line}`,
    })

    const updated = await payload.update({
      collection: 'users',
      data: {
        phones: [{ ...created, number: `+44 20 7946 0${line}8` }],
      } as never,
      id: user.id,
      overrideAccess: true,
    })
    expect((updated as { phones: Phone[] }).phones[0]).toMatchObject({
      country: 'GB',
      ext: '12',
      nationalNumber: `2079460${line}8`,
      number: `+442079460${line}8`,
    })
  })
})

describe('deleting an account another profile relates to', () => {
  it('removes the other profile’s edge to it, and the delete succeeds', async () => {
    const stamp = Date.now()
    const [a, b] = await Promise.all(
      ['a', 'b'].map((side) =>
        payload.create({
          collection: 'users',
          data: {
            email: `related-${side}-${stamp}@example.org`,
            password: 'int-test-password-1',
          } as never,
          overrideAccess: true,
        }),
      ),
    )
    // The mirror hook gives B the inverse edge to A.
    await payload.update({
      collection: 'users',
      id: a!.id,
      data: {
        relationships: [{ relatedUser: b!.id, type: 'sibling' }],
      } as never,
      overrideAccess: true,
    })

    await payload.delete({
      collection: 'users',
      id: b!.id,
      overrideAccess: true,
    })

    const after = await payload.findByID({
      collection: 'users',
      id: a!.id,
      depth: 0,
      overrideAccess: true,
    })
    expect(
      (after as { relationships?: unknown[] }).relationships ?? [],
    ).toEqual([])
    await payload.delete({
      collection: 'users',
      id: a!.id,
      overrideAccess: true,
    })
  })
})

describe("a closed account's secondary address", () => {
  const closedLongAgo = new Date(
    Date.now() - 400 * 24 * 60 * 60 * 1000,
  ).toISOString()

  const closedProfile = async (tag: string) => {
    const stamp = `${tag}-${Date.now()}`
    const secondary = `int-second-${stamp}@example.org`
    const user = await payload.create({
      collection: 'users',
      data: {
        email: `int-first-${stamp}@example.org`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      id: user.id,
      data: {
        emails: [
          { address: user.email, isPrimary: true },
          { address: secondary, isPrimary: false },
        ],
      } as never,
      overrideAccess: true,
    })
    // What closing an account writes about itself.
    await payload.create({
      collection: 'user-journal',
      data: { event: 'closed', user: user.id } as never,
      overrideAccess: true,
    })
    return { secondary, user }
  }

  const close = (id: number | string) =>
    payload.update({
      collection: 'users',
      id,
      data: { deletedAt: closedLongAgo } as never,
      overrideAccess: true,
    })

  it("is released once the window has passed, the account's own journal notwithstanding", async () => {
    const { secondary, user } = await closedProfile('free')
    await close(user.id)

    expect(await releaseExpiredEmailClaim({ email: secondary, payload })).toBe(
      true,
    )
  })

  it('is held while the profile holds a record a person would lose', async () => {
    const { secondary, user } = await closedProfile('held')
    await payload.create({
      collection: 'user-documents',
      data: { owner: user.id, title: 'Held' } as never,
      // The smallest PNG there is: the collection reads a file's own bytes.
      file: {
        data: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
          'base64',
        ),
        mimetype: 'image/png',
        name: `held-${Date.now()}.png`,
        size: 68,
      },
      overrideAccess: true,
    })
    await close(user.id)

    expect(await releaseExpiredEmailClaim({ email: secondary, payload })).toBe(
      false,
    )
  })
})

describe('the bearer tokens on an account', () => {
  // Holding the string redeems it with no session, so no read returns it,
  // past access or not (`hidden`, as Payload hides its own tokens); the
  // code that writes `emails` back whole and the endpoints that redeem
  // read it with `showHiddenFields`.
  const tokenStamp = Date.now().toString(36)
  const endpoint = (path: string) => {
    const found = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === path,
    )
    if (!found) throw new Error(`No ${path} endpoint`)
    return found
  }
  const redeem = async (path: string, token: string) => {
    const req = await createPayloadRequest({ payload })
    Object.assign(req, { data: { token } })
    return (await endpoint(path).handler(req)) as Response
  }
  const read = (id: number | string, showHiddenFields = false) =>
    payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
      showHiddenFields,
      trash: true,
    })

  it('reads the preferred locale of a new address inside the write that set it', async () => {
    const before = `locale-before-${tokenStamp}@example.test`
    const after = `locale-after-${tokenStamp}@example.test`
    const person = await payload.create({
      collection: 'users',
      data: {
        email: before,
        emailVerified: true,
        password: 'int-test-password-1',
        preferredLocale: 'es',
      } as never,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ payload })
    await initTransaction(req)
    try {
      await payload.update({
        collection: 'users',
        id: person.id,
        data: { email: after } as never,
        overrideAccess: true,
        req,
      })
      // The revert notice is mailed from this write's hook, before commit.
      expect(await preferredLocaleOf(payload, after, req)).toBe('es')
      expect(await preferredLocaleOf(payload, after)).toBeUndefined()
    } finally {
      await killTransaction(req)
    }
  })

  it('keeps an email change’s revert token out of every read, through a write of the rows, until it is redeemed', async () => {
    const first = `revert-first-${tokenStamp}@example.test`
    const second = `revert-second-${tokenStamp}@example.test`
    const person = await payload.create({
      collection: 'users',
      data: {
        email: first,
        emailVerified: true,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    // A verified account's sign-in address changes: the old row is armed.
    await payload.update({
      collection: 'users',
      id: person.id,
      data: { email: second, emailVerified: true } as never,
      overrideAccess: true,
    })
    const armed = (await read(person.id, true)).emails?.find(
      (row) => row.address === first,
    )
    const token = armed?.revertToken
    expect(token).toBeTruthy()
    expect(
      (await read(person.id)).emails?.every((row) => !('revertToken' in row)),
    ).toBe(true)

    // Another write of the whole row set keeps it.
    await updateEmailRows({
      mutate: (rows) => [
        ...rows,
        { address: `revert-third-${tokenStamp}@example.test` },
      ],
      payload,
      userId: person.id,
    })
    expect(
      (await read(person.id, true)).emails?.find((row) => row.address === first)
        ?.revertToken,
    ).toBe(token)

    expect((await redeem('/revert-email', token!)).status).toBe(200)
    const reverted = await read(person.id, true)
    expect(reverted.email).toBe(first)
    expect(
      reverted.emails?.find((row) => row.address === first)?.revertToken ??
        null,
    ).toBeNull()
  })

  it('keeps a closure link’s token out of every read, and still closes the account with it', async () => {
    const person = await payload.create({
      collection: 'users',
      data: {
        email: `closure-${tokenStamp}@example.test`,
        emailVerified: true,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const token = await issueAccountDeletionToken({
      payload,
      req: await createPayloadRequest({ payload }),
      userId: person.id,
    })
    expect(await read(person.id)).not.toHaveProperty('deletionToken')
    expect((await read(person.id, true)).deletionToken).toBe(token)

    expect((await redeem('/confirm-account-deletion', token)).status).toBe(200)
    const closed = await read(person.id, true)
    expect(closed.deletedAt).toBeTruthy()
    expect(closed.deletionToken ?? null).toBeNull()
  })
})

describe('a step-up', () => {
  it('locks for 15 minutes after five wrong passwords, and starts again once the lock runs out', async () => {
    const auth = authOf(payload)
    const email = `step-up-${Date.now().toString(36)}@example.test`
    const password = 'int-test-password-1'
    await auth.api.signUpEmail({ body: { email, name: 'Step Up', password } })
    const person = (
      await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0]!
    await payload.update({
      collection: 'users',
      data: { emailVerified: true } as never,
      id: person.id,
      overrideAccess: true,
    })
    const signedIn = await auth.api.signInEmail({
      body: { email, password },
      returnHeaders: true,
    })
    const cookie = signedIn.headers
      .getSetCookie()
      .map((each) => each.split(';')[0])
      .join('; ')
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/request-email-change',
    )!
    const changeTo = async (tried: string) => {
      const req = await createPayloadRequest({ payload })
      Object.assign(req, {
        data: { newEmail: `moved-${email}`, password: tried },
        headers: new Headers({ cookie }),
        user: { ...person, collection: 'users' },
      })
      return (await endpoint.handler(req)) as Response
    }
    const attempts = async () =>
      (
        (await payload.db.findOne({
          collection: 'users',
          select: { stepUpAttempts: true },
          where: { id: { equals: person.id } },
        })) as { stepUpAttempts?: number }
      ).stepUpAttempts

    for (let wrong = 0; wrong < 5; wrong += 1) {
      expect((await changeTo('not-the-password')).status).toBe(400)
    }
    const locked = await changeTo(password)
    expect(locked.status).toBe(429)
    expect((await locked.json()).retryAfterMs).toBeGreaterThan(0)

    await payload.db.updateOne({
      collection: 'users',
      data: { stepUpLockUntil: new Date(Date.now() - 1000).toISOString() },
      where: { id: { equals: person.id } },
    })
    expect((await changeTo('not-the-password')).status).toBe(400)
    expect(await attempts()).toBe(1)
    await changeTo(password)
    expect(await attempts()).toBe(0)
  })
})

describe('promoting an address', () => {
  it('takes the password, and mails the address it replaces an undo link', async () => {
    const auth = authOf(payload)
    const stamp = Date.now().toString(36)
    const email = `promotes-${stamp}@example.test`
    const second = `promoted-${stamp}@example.test`
    const password = 'int-test-password-1'
    await auth.api.signUpEmail({ body: { email, name: 'Promotes', password } })
    const person = (
      await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0]!
    await payload.update({
      collection: 'users',
      data: { emailVerified: true } as never,
      id: person.id,
      overrideAccess: true,
    })
    await updateEmailRows({
      mutate: (rows) => [...rows, { address: second }],
      payload,
      userId: person.id,
    })
    const signedIn = await auth.api.signInEmail({
      body: { email, password },
      returnHeaders: true,
    })
    const cookie = signedIn.headers
      .getSetCookie()
      .map((each) => each.split(';')[0])
      .join('; ')
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/promote-email',
    )!
    const promote = async (tried?: string) => {
      const req = await createPayloadRequest({ payload })
      Object.assign(req, {
        data: { address: second, password: tried },
        headers: new Headers({ cookie }),
        user: { ...person, collection: 'users' },
      })
      return (await endpoint.handler(req)) as Response
    }
    const stored = () =>
      payload.findByID({
        collection: 'users',
        depth: 0,
        id: person.id,
        overrideAccess: true,
        showHiddenFields: true,
      })

    expect((await promote()).status).toBe(400)
    expect((await promote('not-the-password')).status).toBe(400)
    expect((await stored()).email).toBe(email)

    expect((await promote(password)).status).toBe(200)
    const promoted = await stored()
    expect(promoted.email).toBe(second)
    expect(
      promoted.emails?.find((row) => row.address === second)?.isPrimary,
    ).toBe(true)
    const previous = promoted.emails?.find((row) => row.address === email)
    expect(previous?.isPrimary).toBe(false)
    expect(previous?.revertToken).toBeTruthy()
  })
})

describe('a linked provider’s address', () => {
  it('is recorded only when the provider says it is verified', async () => {
    const stamp = Date.now().toString(36)
    const person = await payload.create({
      collection: 'users',
      data: {
        email: `links-${stamp}@example.test`,
        emailVerified: true,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const validate = validateUserInfo(() => payload)!
    const link = (email: string, emailVerified: boolean) =>
      validate(
        {
          source: {
            action: 'link-account',
            method: 'oauth',
            oauth: { providerId: 'google' },
          },
          user: { email, emailVerified, id: person.id },
        },
        {} as never,
      )
    await link(`unverified-${stamp}@example.test`, false)
    await link(`verified-${stamp}@example.test`, true)

    const addresses = (
      await payload.findByID({
        collection: 'users',
        depth: 0,
        id: person.id,
        overrideAccess: true,
      })
    ).emails?.map((row) => row.address)
    expect(addresses).toContain(`verified-${stamp}@example.test`)
    expect(addresses).not.toContain(`unverified-${stamp}@example.test`)
  })
})

describe('adding an address', () => {
  it('sends one link a minute per account, and waits alike for an address another account holds', async () => {
    const auth = authOf(payload)
    const stamp = Date.now().toString(36)
    const email = `adds-${stamp}@example.test`
    const password = 'int-test-password-1'
    // Asking takes a recent sign-in, so the member signs in first.
    await auth.api.signUpEmail({ body: { email, name: 'Adds', password } })
    const person = (
      await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0]
    await payload.update({
      collection: 'users',
      data: { emailVerified: true } as never,
      id: person!.id,
      overrideAccess: true,
    })
    const signedIn = await auth.api.signInEmail({
      body: { email, password },
      returnHeaders: true,
    })
    const cookie = signedIn.headers
      .getSetCookie()
      .map((each) => each.split(';')[0])
      .join('; ')
    const holder = await payload.create({
      collection: 'users',
      data: {
        email: `holds-${stamp}@example.test`,
        emailVerified: true,
        password,
      } as never,
      overrideAccess: true,
    })
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/request-add-email',
    )!
    const add = async (newEmail: string) => {
      const req = await createPayloadRequest({ payload })
      Object.assign(req, {
        data: { newEmail },
        headers: new Headers({ cookie }),
        user: { ...person!, collection: 'users' },
      })
      return (await endpoint.handler(req)) as Response
    }
    const lapse = () =>
      payload.kv.set(`profile:add-email:${person!.id}`, {
        at: Date.now() - 61_000,
      })

    expect((await add(`second-${stamp}@example.test`)).status).toBe(200)
    const again = await add(`third-${stamp}@example.test`)
    expect(again.status).toBe(429)
    expect((await again.json()).retryAfterMs).toBeGreaterThan(0)

    await lapse()
    expect((await add(holder!.email as string)).status).toBe(200)
    expect((await add(`third-${stamp}@example.test`)).status).toBe(429)
    await lapse()
    expect((await add(`third-${stamp}@example.test`)).status).toBe(200)
  })
})

describe('a sign-in refused', () => {
  const signIn = (headers: Record<string, string>) =>
    authOf(payload).handler(
      new Request('http://localhost:3000/api/auth/sign-in/email', {
        body: JSON.stringify({
          email: 'nobody-in-spanish@example.test',
          password: 'not-the-password-1',
        }),
        headers: { 'content-type': 'application/json', ...headers },
        method: 'POST',
      }),
    )

  it("is worded in the page's language, as Payload words its own", async () => {
    const refused = await signIn({ 'accept-language': 'es' })
    expect(refused.status).toBe(401)
    expect(await refused.json()).toMatchObject({
      code: 'INVALID_EMAIL_OR_PASSWORD',
      message: 'Correo electrónico o contraseña inválidos',
    })
  })

  it('reads the fallback language where the app enables no other', async () => {
    const refused = await signIn({ 'accept-language': 'hi' })
    expect((await refused.json()).message).toBe('Invalid email or password')
  })
})

describe('the sign-in limit', () => {
  it('counts in the database, where every instance reads the same count', async () => {
    const response = await authOf(payload).handler(
      new Request('http://localhost:3000/api/auth/sign-in/email', {
        body: JSON.stringify({
          email: 'nobody-signs-in@example.test',
          password: 'not-the-password-1',
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }),
    )
    expect(response.status).toBe(401)
    const { totalDocs } = await payload.count({
      collection: 'rateLimits',
      overrideAccess: true,
    })
    expect(totalDocs).toBeGreaterThan(0)
  })
})

describe('a merge', () => {
  it('that fails at a step keeps nothing it did before it', async () => {
    const stamp = Date.now().toString(36)
    const person = (name: string) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${name}-${stamp}@example.test`,
          name,
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
    const survivor = await person('survivor')
    const loser = await person('loser')
    const emailsOf = async (id: number | string) =>
      (
        (await payload.findByID({
          collection: 'users',
          depth: 0,
          id,
          overrideAccess: true,
        })) as { emails?: { address: string }[] }
      ).emails?.map((row) => row.address) ?? []
    await updateEmailRows({
      mutate: (rows) => [
        ...rows,
        { address: `loser-second-${stamp}@example.test` },
      ],
      payload,
      userId: loser.id,
    })
    const loserEmails = await emailsOf(loser.id)
    expect(loserEmails).toContain(`loser-second-${stamp}@example.test`)

    // The generic repoint comes after the addresses are folded in; it fails.
    const update = payload.update.bind(payload)
    const spy = vi
      .spyOn(payload, 'update')
      .mockImplementation(((args: { collection: string }) =>
        args.collection === 'user-notes'
          ? Promise.reject(new Error('injected'))
          : update(args as never)) as never)
    try {
      await expect(
        mergeUsers({
          loserId: String(loser.id),
          payload,
          req: await createPayloadRequest({ payload }),
          survivorId: String(survivor.id),
        }),
      ).rejects.toThrow(/injected/)
    } finally {
      spy.mockRestore()
    }

    expect(await emailsOf(loser.id)).toEqual(loserEmails)
    expect(await emailsOf(survivor.id)).not.toContain(
      `loser-second-${stamp}@example.test`,
    )
  })
})

describe('a merge of a verified account', () => {
  it('folds its sign-in address into the survivor and deletes it', async () => {
    const stamp = Date.now().toString(36)
    const person = (name: string) =>
      payload.create({
        collection: 'users',
        data: {
          email: `${name}-verified-${stamp}@example.test`,
          emailVerified: true,
          name,
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
    const survivor = await person('survivor')
    const loser = await person('loser')
    await mergeUsers({
      loserId: String(loser.id),
      payload,
      req: await createPayloadRequest({ payload }),
      survivorId: String(survivor.id),
    })
    const kept = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: survivor.id,
      overrideAccess: true,
    })) as { emails?: { address: string; isPrimary?: boolean }[] }
    expect(kept.emails).toEqual([
      expect.objectContaining({ address: survivor.email, isPrimary: true }),
      expect.objectContaining({ address: loser.email, isPrimary: false }),
    ])
    const gone = await payload.find({
      collection: 'users',
      overrideAccess: true,
      trash: true,
      where: { id: { equals: loser.id } },
    })
    expect(gone.docs).toEqual([])
  })
})

describe('an erasure', () => {
  const eraseStamp = `erase-${Date.now().toString(36)}`
  const PIXEL = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  )

  it('names a clean-up step whose rows failed to delete, and journals nothing as done', async () => {
    const stamp = Date.now()
    const [member, eraser] = await Promise.all(
      [
        `failing-${stamp}@example.test`,
        `failing-eraser-${stamp}${STAFF_DOMAIN}`,
      ].map((email) =>
        payload.create({
          collection: 'users',
          data: { email, name: 'Failing', password: 'int-test-password-1' },
          overrideAccess: true,
        } as never),
      ),
    )
    await payload.create({
      collection: 'pending-email-links',
      data: {
        address: `pending-${stamp}@example.test`,
        owner: member!.id,
        token: `failing-${stamp}`,
        tokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      } as never,
      overrideAccess: true,
    })
    // Payload answers a document whose delete throws with an `errors` row,
    // not a rejection.
    const hooks = payload.collections['pending-email-links'].config.hooks
    const refuse = () => {
      throw new Error('the database is away')
    }
    hooks.beforeDelete.push(refuse)
    try {
      const { eraseEndpoint } = await import('../../src/users/endpoints/erase')
      const req = await createPayloadRequest({
        payload,
        user: { ...eraser, collection: 'users' } as never,
      })
      req.routeParams = { id: String(member!.id) }
      const response = (await eraseEndpoint.handler(req)) as Response
      expect(response.status).toBe(500)
      expect((await response.json()).failed).toContain(
        'clearing pending addresses',
      )
    } finally {
      hooks.beforeDelete.splice(hooks.beforeDelete.indexOf(refuse), 1)
    }
    const { totalDocs } = await payload.count({
      collection: 'user-journal',
      overrideAccess: true,
      where: {
        and: [
          { user: { equals: member!.id } },
          { event: { equals: 'erased' } },
        ],
      },
    })
    expect(totalDocs).toBe(0)
  })

  it('deletes the second factor and unconfirmed addresses, and keeps staff documents as records', async () => {
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `member-${eraseStamp}@example.test`,
        name: 'Erasable Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const other = await payload.create({
      collection: 'users',
      data: {
        email: `other-${eraseStamp}@example.test`,
        name: 'Other Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const eraser = await payload.create({
      collection: 'users',
      data: {
        email: `eraser-${eraseStamp}${STAFF_DOMAIN}`,
        name: 'Eraser',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'twoFactors',
      data: {
        backupCodes: 'codes',
        secret: 'secret',
        user: member.id,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'pending-email-links',
      data: {
        address: `second-${eraseStamp}@example.test`,
        owner: member.id,
        token: `token-${eraseStamp}`,
        tokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      } as never,
      overrideAccess: true,
    })
    const request = await payload.create({
      collection: 'user-merge-requests',
      data: {
        loser: other.id,
        loserEmailSnapshot: `other-${eraseStamp}@example.test`,
        survivor: member.id,
        survivorEmailSnapshot: `member-${eraseStamp}@example.test`,
      } as never,
      overrideAccess: true,
    })
    // A completed merge deleted its other side, the same person: the row
    // keeps that address only in its snapshot.
    const merged = await payload.create({
      collection: 'user-merge-requests',
      data: {
        loser: other.id,
        loserEmailSnapshot: `merged-${eraseStamp}@example.test`,
        survivor: member.id,
        survivorEmailSnapshot: `member-${eraseStamp}@example.test`,
      } as never,
      overrideAccess: true,
    })
    await payload.db.updateOne({
      collection: 'user-merge-requests',
      data: { loser: null },
      id: merged.id,
    })
    const document = await payload.create({
      collection: 'user-documents',
      data: { owner: member.id, title: 'Tax receipt 2025' } as never,
      file: {
        // One transparent pixel: a scan as staff would upload it.
        data: PIXEL,
        mimetype: 'image/png',
        name: `receipt-${eraseStamp}.png`,
        size: PIXEL.length,
      },
      overrideAccess: true,
    })

    const { eraseEndpoint } = await import('../../src/users/endpoints/erase')
    const req = await createPayloadRequest({
      payload,
      user: { ...eraser, collection: 'users' } as never,
    })
    req.routeParams = { id: String(member.id) }
    const response = (await eraseEndpoint.handler(req)) as Response
    expect(response.status).toBe(200)

    const erased = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: member.id,
      overrideAccess: true,
      trash: true,
    })) as unknown as Record<string, unknown>
    expect(erased.email).toBe(`deleted-${member.id}@deleted.invalid`)
    for (const [collection, field] of [
      ['twoFactors', 'user'],
      ['pending-email-links', 'owner'],
    ] as const) {
      const { totalDocs } = await payload.count({
        collection,
        overrideAccess: true,
        where: { [field]: { equals: member.id } },
      })
      expect(totalDocs, collection).toBe(0)
    }
    const after = await payload.findByID({
      collection: 'user-merge-requests',
      depth: 0,
      id: request.id,
      overrideAccess: true,
    })
    expect(after.survivorEmailSnapshot).toBe(
      `deleted-${member.id}@deleted.invalid`,
    )
    expect(after.loserEmailSnapshot).toBe(`other-${eraseStamp}@example.test`)
    const mergedAfter = await payload.findByID({
      collection: 'user-merge-requests',
      depth: 0,
      id: merged.id,
      overrideAccess: true,
    })
    expect(mergedAfter.loserEmailSnapshot).toBe(
      `deleted-${member.id}@deleted.invalid`,
    )

    // Asked again, the clean-up runs again and the answer says so.
    const again = (await eraseEndpoint.handler(req)) as Response
    expect(await again.json()).toEqual({ alreadyErased: true, ok: true })
    // And the line that says what the erasure did survives the rerun, once.
    const record = await payload.find({
      collection: 'user-journal',
      depth: 0,
      overrideAccess: true,
      where: {
        and: [{ user: { equals: member.id } }, { event: { equals: 'erased' } }],
      },
    })
    expect(record.docs).toHaveLength(1)
    expect(String(record.docs[0]!.detail)).toMatch(/Erased under GDPR/)
    // No mailing module here, so it claims no suppression.
    expect(String(record.docs[0]!.detail)).not.toMatch(/suppress/i)

    // The organization's records stay, and refuse a delete for good.
    const kept = await payload.findByID({
      collection: 'user-documents',
      depth: 0,
      id: document.id,
      overrideAccess: true,
    })
    expect(String(kept.owner)).toBe(String(member.id))
    await expect(
      payload.delete({
        collection: 'users',
        id: member.id,
        overrideAccess: true,
        trash: true,
      }),
    ).rejects.toThrow(/kept as the organization's records/)
    await payload.delete({
      collection: 'user-documents',
      id: document.id,
      overrideAccess: true,
    })
    await payload.delete({
      collection: 'users',
      id: member.id,
      overrideAccess: true,
      trash: true,
    })
  })
})
