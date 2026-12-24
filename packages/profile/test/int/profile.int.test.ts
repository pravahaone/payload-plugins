import { createHash } from 'node:crypto'
import { hashPassword as betterAuthHash } from 'better-auth/crypto'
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

import {
  APIError,
  createPayloadRequest,
  getPayload,
  initTransaction,
  killTransaction,
  type Payload,
} from 'payload'
import { fieldAffectsData } from 'payload/shared'

import { hashToken } from '@pravahaone/shared/payload'

import config, { STAFF_DOMAIN } from '../../dev/payload.config'
import { issueAccountDeletionToken } from '../../src/account/account-deletion'
import { releaseExpiredEmailClaim } from '../../src/account/address-claim'
import { validateUserInfo } from '../../src/account/email-claim'
import { mergeUsers } from '../../src/account/merge-users'
import { updatePhoneRows } from '../../src/account/phones'
import { updateEmailRows } from '../../src/account/user-emails'
import { getAuth, type Auth } from '../../src/auth'
import { createAuth } from '../../src/auth/better-auth.config'
import { getPreferredLocaleByEmail } from '../../src/email/email-locale'
import {
  getProfileOptions,
  resolveProfileOptions,
  type ProfileOptions,
  type ResolvedProfileOptions,
} from '../../src/options'
import { profilePlugin } from '../../src/plugin'
import { getAnswer } from '../answer'
import { testPermissions } from '../options'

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

  it('keeps the name a person sets through /update-user, and builds it from the parts until then', async () => {
    const auth = getAuth(payload)
    const email = `shown-${Date.now().toString(36)}@example.test`
    const password = 'int-test-password-1'
    // The sign-up form sends no name, only the parts.
    await auth.api.signUpEmail({
      body: {
        email,
        familyName: 'Zhang',
        givenName: 'Wei',
        name: '',
        password,
      },
    })
    const stored = async () =>
      (
        await payload.find({
          collection: 'users',
          depth: 0,
          overrideAccess: true,
          where: { email: { equals: email } },
        })
      ).docs[0] as unknown as {
        givenName?: string
        id: number | string
        name: string
      }
    const person = await stored()
    expect(person.name).toBe('Wei Zhang')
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
    const headers = new Headers({
      cookie: signedIn.headers
        .getSetCookie()
        .map((each) => each.split(';')[0])
        .join('; '),
    })
    const updateUser = (body: Record<string, unknown>) =>
      auth.api.updateUser({ body: body as never, headers })

    await updateUser({ name: 'Zhang Wei' })
    expect((await stored()).name).toBe('Zhang Wei')
    // A profile form sends the name back with the parts.
    await updateUser({ givenName: 'Wen', name: 'Zhang Wei' })
    expect(await stored()).toMatchObject({
      givenName: 'Wen',
      name: 'Zhang Wei',
    })
    // Set to what the parts make, it follows them again.
    await updateUser({ name: 'Wen Zhang' })
    await updateUser({ givenName: 'Wei' })
    expect((await stored()).name).toBe('Wei Zhang')
    // The form fills from the session, so it must carry the rebuilt name.
    expect((await auth.api.getSession({ headers }))?.user.name).toBe(
      'Wei Zhang',
    )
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

  it('shows who on staff made or changed an account to staff, never to its member', async () => {
    const stamp = Date.now().toString(36)
    const staff = await payload.create({
      collection: 'users',
      data: {
        email: `stamps-staff-${stamp}${STAFF_DOMAIN}`,
        name: 'Stamping Staff',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const asStaff = { ...staff, collection: 'users' } as never
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `stamps-member-${stamp}@example.test`,
        name: 'Stamped Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
      user: asStaff,
    })
    await payload.update({
      collection: 'users',
      data: { timezone: 'Europe/London' } as never,
      id: member.id,
      overrideAccess: true,
      user: asStaff,
    })
    const read = (user: never) =>
      payload.findByID({
        collection: 'users',
        depth: 0,
        id: member.id,
        overrideAccess: false,
        user,
      })
    const own = await read({ ...member, collection: 'users' } as never)
    expect(own).not.toHaveProperty('createdBy')
    expect(own).not.toHaveProperty('updatedBy')
    expect(await read(asStaff)).toMatchObject({
      createdBy: { value: staff.id },
      updatedBy: { value: staff.id },
    })

    const { exportDataEndpoint } =
      await import('../../src/users/endpoints/export-data')
    const response = (await exportDataEndpoint.handler(
      await createPayloadRequest({
        payload,
        user: { ...member, collection: 'users' } as never,
      }),
    )) as Response
    const body = (await response.json()) as { account: object }
    expect(body.account).not.toHaveProperty('createdBy')
    expect(body.account).not.toHaveProperty('updatedBy')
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

describe("Better Auth's rows of an account", () => {
  const AUTH_COLLECTIONS = [
    'accounts',
    'passkeys',
    'sessions',
    'twoFactors',
  ] as const

  const countRows = async (user: number | string) =>
    Object.fromEntries(
      await Promise.all(
        AUTH_COLLECTIONS.map(async (collection) => {
          const { totalDocs } = await payload.count({
            collection,
            overrideAccess: true,
            where: { user: { equals: user } },
          })
          return [collection, totalDocs] as const
        }),
      ),
    )

  const NONE = { accounts: 0, passkeys: 0, sessions: 0, twoFactors: 0 }

  /** An account with a session, a provider link, a passkey and an app. */
  const createSignedInAccount = async (tag: string) => {
    const stamp = `${tag}-${Date.now()}`
    const { id } = await payload.create({
      collection: 'users',
      data: {
        email: `auth-rows-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const rows = {
      accounts: { accountId: `google-${stamp}`, providerId: 'google' },
      passkeys: {
        backedUp: false,
        counter: 0,
        credentialID: `credential-${stamp}`,
        deviceType: 'singleDevice',
        publicKey: 'not-a-key',
      },
      sessions: {
        expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
        token: `session-${stamp}`,
      },
      twoFactors: { backupCodes: 'codes', secret: 'secret' },
    }
    for (const collection of AUTH_COLLECTIONS) {
      await payload.create({
        collection,
        data: { ...rows[collection], user: id } as never,
        overrideAccess: true,
      })
    }
    for (const [collection, total] of Object.entries(await countRows(id))) {
      expect(total, collection).toBeGreaterThan(0)
    }
    return id
  }

  it('are deleted with an account that is deleted for good', async () => {
    const id = await createSignedInAccount('deleted')

    await payload.delete({ collection: 'users', id, overrideAccess: true })

    expect(await countRows(id)).toEqual(NONE)
  })

  it('stay, with the journal, when a later check refuses the delete', async () => {
    const id = await createSignedInAccount('refused')
    const other = await createSignedInAccount('among-refused')
    const before = await countRows(id)
    await payload.create({
      collection: 'user-journal',
      data: { detail: 'Kept.', event: 'sms-consent-ended', user: id } as never,
      overrideAccess: true,
    })
    const countJournal = async () =>
      (
        await payload.count({
          collection: 'user-journal',
          overrideAccess: true,
          where: { user: { equals: id } },
        })
      ).totalDocs

    const entries = await countJournal()
    const hooks = payload.collections.users.config.hooks
      .beforeDelete as unknown[]
    const refuse = (args: { id: number | string }) => {
      if (args.id === id) throw new APIError('A stay is under way.', 409)
    }
    hooks.push(refuse)
    try {
      await expect(
        payload.delete({ collection: 'users', id, overrideAccess: true }),
      ).rejects.toThrow('A stay is under way.')
      expect(await countJournal()).toBe(entries)
      const bulk = await payload
        .delete({
          collection: 'users',
          overrideAccess: true,
          where: { id: { in: [id, other] } },
        })
        .catch((error: unknown) => error)
      expect(await countJournal()).toBe(entries)
      expect(await countRows(id)).toEqual(before)
      expect(bulk).toMatchObject({
        message: 'No account was deleted. A stay is under way.',
        status: 409,
      })
      expect(await countRows(other)).toEqual(before)
    } finally {
      hooks.splice(hooks.indexOf(refuse), 1)
    }
  })

  it('are deleted when the account is erased, which keeps its row', async () => {
    const id = await createSignedInAccount('erased')
    const eraser = await payload.create({
      collection: 'users',
      data: {
        email: `auth-rows-eraser-${Date.now()}${STAFF_DOMAIN}`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })

    const { eraseEndpoint } = await import('../../src/users/endpoints/erase')
    const req = await createPayloadRequest({
      payload,
      user: { ...eraser, collection: 'users' } as never,
    })
    req.routeParams = { id: String(id) }
    expect((await getAnswer(eraseEndpoint.handler(req))).status).toBe(200)

    expect(await countRows(id)).toEqual(NONE)
    expect(
      await payload.findByID({
        collection: 'users',
        depth: 0,
        id,
        overrideAccess: true,
        trash: true,
      }),
    ).toMatchObject({ erasedAt: expect.any(String) })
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
    return await getAnswer(endpoint(path).handler(req))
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
      expect(await getPreferredLocaleByEmail(payload, after, req)).toBe('es')
      expect(await getPreferredLocaleByEmail(payload, after)).toBeUndefined()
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
    // Only the token's hash is stored; the mailed token is set here.
    expect(armed?.revertTokenHash).toMatch(/^[0-9a-f]{64}$/)
    expect(
      (await read(person.id)).emails?.every(
        (row) => !('revertTokenHash' in row),
      ),
    ).toBe(true)
    const token = `revert-${tokenStamp}`
    await updateEmailRows({
      mutate: (rows) =>
        rows.map((row) =>
          row.address === first
            ? { ...row, revertTokenHash: hashToken(token) }
            : row,
        ),
      payload,
      userId: person.id,
    })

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
        ?.revertTokenHash,
    ).toBe(hashToken(token))

    expect((await redeem('/revert-email', token)).status).toBe(200)
    const reverted = await read(person.id, true)
    expect(reverted.email).toBe(first)
    expect(
      reverted.emails?.find((row) => row.address === first)?.revertTokenHash ??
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
    expect(await read(person.id)).not.toHaveProperty('deletionTokenHash')
    expect((await read(person.id, true)).deletionTokenHash).toBe(
      hashToken(token),
    )

    expect((await redeem('/confirm-account-deletion', token)).status).toBe(200)
    const closed = await read(person.id, true)
    expect(closed.deletedAt).toBeTruthy()
    expect(closed.deletionTokenHash ?? null).toBeNull()
  })
})

describe('a password', () => {
  it('is refused when short or common on sign-up, and an older hash is replaced at sign-in', async () => {
    const auth = getAuth(payload)
    const email = `password-${Date.now().toString(36)}@example.test`
    const refusal = (password: string) =>
      auth.api
        .signUpEmail({ body: { email, name: 'Password', password } })
        .then(
          () => undefined,
          (error: { body?: { code?: string } }) => error.body?.code,
        )
    expect(await refusal('short-pass1')).toBe('PASSWORD_TOO_SHORT')
    expect(await refusal('1q2w3e4r5t6y7u8i9o0p')).toBe('PASSWORD_COMPROMISED')
    const compromised = await auth
      .handler(
        new Request('http://localhost:3000/api/auth/sign-up/email', {
          body: JSON.stringify({
            acceptedTerms: true,
            email,
            name: 'Password',
            password: '1q2w3e4r5t6y7u8i9o0p',
          }),
          headers: {
            'content-language': 'es',
            'content-type': 'application/json',
            origin: 'http://localhost:3000',
          },
          method: 'POST',
        }),
      )
      .then(async (response) => ({
        body: (await response.json()) as { code?: string; message?: string },
        status: response.status,
      }))
    expect(compromised).toEqual({
      body: expect.objectContaining({
        code: 'PASSWORD_COMPROMISED',
        message: expect.stringContaining('demasiado común'),
      }),
      status: 400,
    })

    await auth.api.signUpEmail({
      body: { email, name: 'Password', password: 'int-test-password-1' },
    })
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
    const credential = async () =>
      (
        await payload.find({
          collection: 'accounts',
          depth: 0,
          overrideAccess: true,
          showHiddenFields: true,
          where: {
            and: [
              { user: { equals: person.id } },
              { providerId: { equals: 'credential' } },
            ],
          },
        })
      ).docs[0] as { id: number | string; password?: string }
    expect((await credential()).password).toMatch(/^scrypt\$65536\$8\$2\$/)

    // A shorter password hashed by Better Auth's own hasher, as before.
    await payload.db.updateOne({
      collection: 'accounts',
      data: { password: await betterAuthHash('short-pass1') },
      id: (await credential()).id,
    })
    await auth.api.signInEmail({ body: { email, password: 'short-pass1' } })
    expect((await credential()).password).toMatch(/^scrypt\$65536\$8\$2\$/)
  })

  describe('when the breached-password service cannot be reached', () => {
    /** A Better Auth instance for a site that sets `auth.breachedPasswords`. */
    const authWith = (breachedPasswords: boolean | 'bestEffort') => {
      const options = getProfileOptions(payload)
      const custom = {
        ...payload.config.custom,
        'pravaha.profile': {
          ...options,
          auth: { ...options.auth, breachedPasswords },
        },
      }
      const site = Object.create(payload, {
        config: { value: { ...payload.config, custom } },
      }) as Payload
      return createAuth(site, () => Promise.resolve(null))
    }
    const pwned = vi.fn()

    beforeEach(() => {
      pwned.mockReset()
      const fetch = globalThis.fetch
      vi.stubGlobal(
        'fetch',
        (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
          const url = input instanceof Request ? input.url : String(input)
          if (!url.startsWith('https://api.pwnedpasswords.com/')) {
            return fetch(input, init)
          }
          pwned(url)
          return Promise.reject(new TypeError('fetch failed'))
        },
      )
    })

    afterEach(() => {
      vi.unstubAllGlobals()
    })

    const accountsAt = async (email: string) =>
      (
        await payload.find({
          collection: 'users',
          depth: 0,
          overrideAccess: true,
          where: { email: { equals: email } },
        })
      ).totalDocs

    it('refuses a sign-up by default, asking in the page’s language to try again', async () => {
      const email = `unchecked-${Date.now().toString(36)}@example.test`
      const refused = await authWith(true)
        .handler(
          new Request('http://localhost:3000/api/auth/sign-up/email', {
            body: JSON.stringify({
              acceptedTerms: true,
              email,
              name: 'Unchecked',
              password: 'int-test-password-1',
            }),
            headers: {
              'content-language': 'es',
              'content-type': 'application/json',
              origin: 'http://localhost:3000',
            },
            method: 'POST',
          }),
        )
        .then(async (response) => ({
          body: (await response.json()) as { code?: string; message?: string },
          status: response.status,
        }))
      expect(pwned).toHaveBeenCalledOnce()
      expect(refused).toEqual({
        body: expect.objectContaining({
          code: 'PASSWORD_CHECK_UNAVAILABLE',
          message:
            'No pudimos comprobar esta contraseña en este momento. Por favor, inténtelo de nuevo en unos minutos.',
        }),
        status: 503,
      })
      expect(await accountsAt(email)).toBe(0)
    })

    it('accepts a sign-up when the site makes the check best-effort', async () => {
      const email = `best-effort-${Date.now().toString(36)}@example.test`
      await authWith('bestEffort').api.signUpEmail({
        body: { email, name: 'Best Effort', password: 'int-test-password-1' },
      })
      expect(pwned).toHaveBeenCalledOnce()
      expect(await accountsAt(email)).toBe(1)
    })

    it('is never asked when the site leaves the check off', async () => {
      const email = `unasked-${Date.now().toString(36)}@example.test`
      await authWith(false).api.signUpEmail({
        body: { email, name: 'Unasked', password: 'int-test-password-1' },
      })
      expect(pwned).not.toHaveBeenCalled()
      expect(await accountsAt(email)).toBe(1)
    })
  })
})

describe('the daily purge', () => {
  it('deletes expired verifications and address links, and clears an expired closure link, keeping what is live', async () => {
    const stamp = Date.now().toString(36)
    const past = new Date(Date.now() - 60_000).toISOString()
    const future = new Date(Date.now() + 60 * 60_000).toISOString()
    const person = await payload.create({
      collection: 'users',
      data: {
        deletionTokenExpiresAt: past,
        deletionTokenHash: `purge-${stamp}`,
        email: `purge-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const verification = (identifier: string, expiresAt: string) =>
      payload.create({
        collection: 'verifications',
        data: { expiresAt, identifier, value: 'v' } as never,
        overrideAccess: true,
      })
    const gone = await verification(`purge-old-${stamp}`, past)
    const kept = await verification(`purge-new-${stamp}`, future)
    const link = await payload.create({
      collection: 'pending-email-links',
      data: {
        address: `purge-second-${stamp}@example.test`,
        owner: person.id,
        tokenExpiresAt: past,
        tokenHash: `purge-link-${stamp}`,
      } as never,
      overrideAccess: true,
    })

    const { deleteExpired } = await import('../../src/account/delete-expired')
    await deleteExpired(payload)

    const left = async (collection: 'pending-email-links' | 'verifications') =>
      (
        await payload.find({
          collection,
          depth: 0,
          limit: 0,
          overrideAccess: true,
          pagination: false,
        })
      ).docs.map((doc) => doc.id)
    expect(await left('verifications')).not.toContain(gone.id)
    expect(await left('verifications')).toContain(kept.id)
    expect(await left('pending-email-links')).not.toContain(link.id)
    const after = (await payload.findByID({
      collection: 'users',
      id: person.id,
      depth: 0,
      overrideAccess: true,
      showHiddenFields: true,
    })) as { deletionTokenHash?: null | string }
    expect(after.deletionTokenHash ?? null).toBeNull()
  })
})

describe('a step-up', () => {
  it('locks for 15 minutes after five wrong passwords, and starts again once the lock runs out', async () => {
    const auth = getAuth(payload)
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
      return await getAnswer(endpoint.handler(req))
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
    expect((await locked.json()).errors[0].data.retryAfterMs).toBeGreaterThan(0)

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
    const auth = getAuth(payload)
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
      return await getAnswer(endpoint.handler(req))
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
    expect(previous?.revertTokenHash).toBeTruthy()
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
    const auth = getAuth(payload)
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
      return await getAnswer(endpoint.handler(req))
    }
    const lapse = () =>
      payload.kv.set(`profile:add-email:${person!.id}`, {
        at: Date.now() - 61_000,
      })

    expect((await add(`second-${stamp}@example.test`)).status).toBe(200)
    const again = await add(`third-${stamp}@example.test`)
    expect(again.status).toBe(429)
    expect((await again.json()).errors[0].data.retryAfterMs).toBeGreaterThan(0)

    await lapse()
    expect((await add(holder!.email as string)).status).toBe(200)
    expect((await add(`third-${stamp}@example.test`)).status).toBe(429)
    await lapse()
    expect((await add(`third-${stamp}@example.test`)).status).toBe(200)
  })
})

describe('a sign-in refused', () => {
  const signIn = (headers: Record<string, string>) =>
    getAuth(payload).handler(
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
    const response = await getAuth(payload).handler(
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

describe('a profile save', () => {
  beforeEach(async () => {
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
  })

  it('is kept the sixth time a member fixes their name in one sitting', async () => {
    const auth = getAuth(payload)
    const email = `saves-${Date.now().toString(36)}@example.test`
    const password = 'int-test-password-1'
    await auth.api.signUpEmail({
      body: {
        email,
        familyName: 'Smiht',
        givenName: 'Ana',
        name: '',
        password,
      },
    })
    const { docs } = await payload.find({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      where: { email: { equals: email } },
    })
    const id = docs[0]!.id
    await payload.update({
      collection: 'users',
      data: { emailVerified: true } as never,
      id,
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
    const save = (familyName: string) =>
      auth.handler(
        new Request('http://localhost:3000/api/auth/update-user', {
          body: JSON.stringify({ familyName }),
          headers: {
            'content-type': 'application/json',
            cookie,
            'x-forwarded-for': '198.51.100.23',
          },
          method: 'POST',
        }),
      )

    for (const familyName of ['Smith', 'Smyth', 'Smith', 'Smith-L', 'Smith']) {
      expect((await save(familyName)).status).toBe(200)
    }
    expect((await save('Smith-Lee')).status).toBe(200)
    const kept = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
    })) as unknown as { familyName?: string }
    expect(kept.familyName).toBe('Smith-Lee')
  })
})

describe('the visitor’s address the limits count by', () => {
  // `/two-factor/send-otp` allows 5 a minute, the lowest limit.
  const LIMIT = 5
  const send = async (auth: Auth, headers: Record<string, string>) =>
    (
      await auth.handler(
        new Request('http://localhost:3000/api/auth/two-factor/send-otp', {
          body: '{}',
          headers: { 'content-type': 'application/json', ...headers },
          method: 'POST',
        }),
      )
    ).status
  const spendLimit = async (auth: Auth, headers: Record<string, string>) => {
    for (let sent = 0; sent < LIMIT; sent += 1) {
      expect(await send(auth, headers)).not.toBe(429)
    }
    expect(await send(auth, headers)).toBe(429)
  }
  /** A Better Auth instance as `createAuth` builds it for a site that sets `auth.ipAddress`. */
  const authWith = (
    ipAddress: NonNullable<ProfileOptions['auth']>['ipAddress'],
  ) => {
    const options = getProfileOptions(payload)
    const custom = {
      ...payload.config.custom,
      'pravaha.profile': {
        ...options,
        auth: {
          ...options.auth,
          ipAddress: resolveProfileOptions({ auth: { ipAddress } }).auth
            .ipAddress,
        },
      },
    }
    const site = Object.create(payload, {
      config: { value: { ...payload.config, custom } },
    }) as Payload
    return createAuth(site, () => Promise.resolve(null))
  }

  beforeEach(async () => {
    await payload.db.deleteMany({ collection: 'rateLimits', where: {} })
  })

  it('counts every visitor behind two proxies as one when nothing is set', async () => {
    const auth = getAuth(payload)
    await spendLimit(auth, { 'x-forwarded-for': '203.0.113.7, 10.0.0.2' })
    expect(
      await send(auth, { 'x-forwarded-for': '198.51.100.9, 10.0.0.2' }),
    ).toBe(429)
  })

  it('counts each visitor apart by the header the site names', async () => {
    const auth = authWith({ ipAddressHeaders: ['cf-connecting-ip'] })
    await spendLimit(auth, { 'cf-connecting-ip': '203.0.113.7' })
    expect(await send(auth, { 'cf-connecting-ip': '198.51.100.9' })).toBe(401)
  })

  it('reads the visitor past the proxies the site trusts', async () => {
    const auth = authWith({ trustedProxies: ['10.0.0.0/8'] })
    await spendLimit(auth, { 'x-forwarded-for': '203.0.113.7, 10.0.0.2' })
    expect(
      await send(auth, { 'x-forwarded-for': '198.51.100.9, 10.0.0.2' }),
    ).toBe(401)
  })

  it('refuses to start on a proxy that is not an address or a range, or an empty header', async () => {
    const start = (ipAddress: object) =>
      profilePlugin({
        access: testPermissions,
        auth: { ipAddress },
      })({ db: { defaultIDType: 'text' } } as never)
    await expect(start({ trustedProxies: ['10.0.0.0/33'] })).rejects.toThrow(
      'auth.ipAddress.trustedProxies: "10.0.0.0/33" is not an IP address or CIDR range',
    )
    await expect(start({ ipAddressHeaders: [' '] })).rejects.toThrow(
      'auth.ipAddress.ipAddressHeaders: " " is not a header name',
    )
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
    const getEmails = async (id: number | string) =>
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
    const loserEmails = await getEmails(loser.id)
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

    expect(await getEmails(loser.id)).toEqual(loserEmails)
    expect(await getEmails(survivor.id)).not.toContain(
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
        tokenHash: `failing-${stamp}`,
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
      const response = await getAnswer(eraseEndpoint.handler(req))
      expect(response.status).toBe(500)
      expect((await response.json()).errors[0].data.failed).toContain(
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
        termsAcceptedAt: new Date().toISOString(),
        termsAcceptedVersion: '1',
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
        tokenHash: `token-${eraseStamp}`,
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
    const response = await getAnswer(eraseEndpoint.handler(req))
    expect(response.status).toBe(200)

    const erased = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: member.id,
      overrideAccess: true,
      trash: true,
    })) as unknown as Record<string, unknown>
    expect(erased.email).toBe(`deleted-${member.id}@deleted.invalid`)
    expect(erased.termsAcceptedVersion ?? null).toBeNull()
    expect(erased.termsAcceptedAt ?? null).toBeNull()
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
    const again = await getAnswer(eraseEndpoint.handler(req))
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

describe('erasure beyond the profile', () => {
  it('clears the preferences and Better Auth’s pending links and codes for the person', async () => {
    const stamp = Date.now().toString(36)
    const email = `pending-codes-${stamp}@example.test`
    const member = await payload.create({
      collection: 'users',
      data: {
        email,
        name: 'Pending Codes',
        password: 'int-test-password-1',
        preferredLocale: 'es',
        timezone: 'Europe/Madrid',
      } as never,
      overrideAccess: true,
    })
    const expiresAt = new Date(Date.now() + 60_000).toISOString()
    // An emailed code's identifier is stored as Better Auth hashes it.
    const hashed = (identifier: string) =>
      createHash('sha256').update(identifier).digest('base64url')
    const others = hashed(`sign-in-otp-x${email}`)
    const rows = [
      // A reset names the account; a magic link and an emailed code the address.
      { identifier: `reset-password:${stamp}`, value: String(member.id) },
      { identifier: `magic-${stamp}`, value: JSON.stringify({ email }) },
      { identifier: hashed(`sign-in-otp-${email}`), value: '123456:0' },
      // Someone else's, which stays.
      { identifier: others, value: '654321:0' },
    ]
    for (const row of rows) {
      await payload.create({
        collection: 'verifications',
        data: { ...row, expiresAt } as never,
        overrideAccess: true,
      })
    }
    const { eraseAccount } = await import('../../src/account/erase-account')
    const result = await eraseAccount({
      id: member.id,
      payload,
      req: await createPayloadRequest({ payload }),
    })
    expect(result).toEqual({ alreadyErased: false, failed: [] })

    const left = await payload.find({
      collection: 'verifications',
      depth: 0,
      overrideAccess: true,
      pagination: false,
      showHiddenFields: true,
      where: {
        or: [
          { identifier: { contains: stamp } },
          { identifier: { in: rows.map((row) => row.identifier) } },
        ],
      },
    })
    // Only someone else's stays.
    expect(left.docs.map((row) => row.identifier)).toEqual([others])

    const erased = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: member.id,
      overrideAccess: true,
      trash: true,
    })) as { preferredLocale?: null | string; timezone?: null | string }
    expect(erased.preferredLocale ?? null).toBeNull()
    expect(erased.timezone ?? null).toBeNull()
  })
})

describe('a closed account after its recovery window', () => {
  const DAY = 24 * 60 * 60 * 1000

  const closedAccount = async (closedDaysAgo: number) => {
    const stamp = `${Date.now().toString(36)}-${closedDaysAgo}`
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `closed-${stamp}@example.test`,
        name: 'Closed Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      data: {
        deletedAt: new Date(Date.now() - closedDaysAgo * DAY).toISOString(),
      } as never,
      id: member.id,
      overrideAccess: true,
    })
    return member.id
  }

  const getState = async (id: number | string) => {
    const user = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
      trash: true,
    })) as { erasedAt?: null | string }
    const warned = await payload.count({
      collection: 'user-journal',
      overrideAccess: true,
      where: {
        and: [
          { user: { equals: id } },
          { event: { equals: 'erasure-warned' } },
        ],
      },
    })
    return { erased: Boolean(user.erasedAt), warned: warned.totalDocs }
  }

  it('is warned first, then erased once the warning days have passed', async () => {
    const { eraseClosedAccounts } =
      await import('../../src/account/erase-closed')
    const recent = await closedAccount(1)
    const nearing = await closedAccount(25)
    const req = await createPayloadRequest({ payload })

    await eraseClosedAccounts(req)
    expect(await getState(recent)).toEqual({ erased: false, warned: 0 })
    expect(await getState(nearing)).toEqual({ erased: false, warned: 1 })

    // A run on the same day warns nobody twice.
    await eraseClosedAccounts(req)
    expect(await getState(nearing)).toEqual({ erased: false, warned: 1 })

    // Past the window and the warning's days, it is erased.
    await eraseClosedAccounts(req, Date.now() + 8 * DAY)
    expect(await getState(nearing)).toEqual({ erased: true, warned: 1 })
    expect(await getState(recent)).toEqual({ erased: false, warned: 0 })
  })
})

describe('a member’s data export', () => {
  it('answers the member’s own account and records, and refuses a visitor', async () => {
    const { exportDataEndpoint } =
      await import('../../src/users/endpoints/export-data')
    const stamp = Date.now().toString(36)
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `export-${stamp}@example.test`,
        name: 'Exporting Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'user-notes',
      data: { body: 'Visible note', user: member.id } as never,
      overrideAccess: true,
    })
    const staff = await payload.create({
      collection: 'users',
      data: {
        email: `export-staff-${stamp}${STAFF_DOMAIN}`,
        name: 'Staff Member',
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    // Who acted is a staff account; one entry is about the person alone,
    // the other names someone else.
    for (const [event, detail] of [
      ['phone-changed', 'Primary phone number changed by the account holder.'],
      ['records-reassigned', 'Reassigned 2 record(s) to profile other-id.'],
    ]) {
      await payload.create({
        collection: 'user-journal',
        data: { detail, event, user: member.id } as never,
        overrideAccess: true,
        user: { ...staff, collection: 'users' } as never,
      })
    }
    // An acceptance journals the person's own words of what they accepted.
    await payload.update({
      collection: 'users',
      data: {
        termsAcceptedAt: new Date().toISOString(),
        termsAcceptedVersion: '1.0',
      } as never,
      id: member.id,
      overrideAccess: true,
    })

    const visitor = await createPayloadRequest({ payload })
    expect((await getAnswer(exportDataEndpoint.handler(visitor))).status).toBe(
      401,
    )

    const req = await createPayloadRequest({
      payload,
      user: { ...member, collection: 'users' } as never,
    })
    const response = await getAnswer(exportDataEndpoint.handler(req))
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Disposition')).toMatch(/attachment/)
    const body = (await response.json()) as {
      account: { email: string }
      history: unknown[]
      records: Record<string, { body?: string }[]>
    }
    expect(body.account.email).toBe(`export-${stamp}@example.test`)
    expect(body.records['user-notes']?.map((note) => note.body)).toEqual([
      'Visible note',
    ])
    // The history, its own detail kept, another's dropped, no actor.
    expect(body.history).toEqual([
      {
        at: expect.any(String),
        detail: 'Primary phone number changed by the account holder.',
        event: 'phone-changed',
      },
      { at: expect.any(String), event: 'records-reassigned' },
      {
        at: expect.any(String),
        detail: 'Accepted the terms of use, version 1.0.',
        event: 'terms-accepted',
      },
    ])
    expect(JSON.stringify(body)).not.toContain(String(staff.id))
  })
})

describe('an address written by hand', () => {
  it('is stored in lower case, as the unique index compares it', async () => {
    const stamp = Date.now().toString(36)
    const person = await payload.create({
      collection: 'users',
      data: {
        email: `lower-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await updateEmailRows({
      mutate: (rows) => [...rows, { address: `Second-${stamp}@Example.Test` }],
      payload,
      userId: person.id,
    })
    const stored = (await payload.findByID({
      collection: 'users',
      id: person.id,
      depth: 0,
      overrideAccess: true,
    })) as { emails?: { address: string }[] }
    expect(stored.emails?.map((row) => row.address)).toContain(
      `second-${stamp}@example.test`,
    )
  })
})

describe('a terms acceptance', () => {
  const stamp = `terms-${Date.now().toString(36)}`
  const accepted = (version: string, versionId: string) => ({
    termsAcceptedAt: new Date().toISOString(),
    termsAcceptedLocale: 'es',
    termsAcceptedMinimumAge: 16,
    termsAcceptedVersion: version,
    termsAcceptedVersionId: versionId,
  })
  const getEntries = async (user: number | string) =>
    (
      await payload.find({
        collection: 'user-journal',
        depth: 0,
        overrideAccess: true,
        sort: 'createdAt',
        where: {
          and: [
            { user: { equals: user } },
            { event: { equals: 'terms-accepted' } },
          ],
        },
      })
    ).docs as { detail?: null | string; detailErased?: boolean }[]
  const person = (name: string, data: Record<string, unknown> = {}) =>
    payload.create({
      collection: 'users',
      data: {
        email: `${name}-${stamp}@example.test`,
        name,
        password: 'int-test-password-1',
        ...data,
      } as never,
      overrideAccess: true,
    })

  it('is journaled once each time, at sign-up and again for a newer version, never by another save', async () => {
    const member = await person('accepting', accepted('1.0', '41'))
    expect((await getEntries(member.id)).map(({ detail }) => detail)).toEqual([
      'Accepted the terms of use, version 1.0 (published text 41), on a page in es, stating an age of at least 16.',
    ])
    // A save that leaves the acceptance as it was journals nothing.
    await payload.update({
      collection: 'users',
      data: { givenName: 'Pat' } as never,
      id: member.id,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      data: accepted('2.0', '57') as never,
      id: member.id,
      overrideAccess: true,
    })
    const entries = await getEntries(member.id)
    expect(entries).toHaveLength(2)
    expect(entries[0]!.detail).toContain('version 1.0')
    expect(entries[1]!.detail).toContain('version 2.0')
  })

  it('is journaled for a sign-up through Better Auth, whose adapter saves through Payload', async () => {
    const { createAuth } = await import('../../src/auth/better-auth.config')
    const auth = createAuth(payload, async () => ({
      version: '3.0',
      versionId: 9,
    }))
    const email = `signs-up-${stamp}@example.test`
    await auth.api.signUpEmail({
      body: { email, name: 'Signs Up', password: 'int-test-password-1' },
    })
    const person = (
      await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
    ).docs[0]!
    expect((await getEntries(person.id)).map(({ detail }) => detail)).toEqual([
      expect.stringContaining('version 3.0 (published text 9)'),
    ])
  })

  it('is not journaled by a merge, which carries the loser’s entries to the survivor', async () => {
    const survivor = await person('terms-survivor', accepted('2.0', '57'))
    const loser = await person('terms-loser', accepted('1.0', '41'))
    await mergeUsers({
      loserId: String(loser.id),
      payload,
      req: await createPayloadRequest({ payload }),
      survivorId: String(survivor.id),
    })
    const entries = await getEntries(survivor.id)
    expect(
      entries.map(({ detail }) => detail?.match(/version \S+/)?.[0]),
    ).toEqual(expect.arrayContaining(['version 2.0', 'version 1.0']))
    expect(entries).toHaveLength(2)
  })

  it('is not journaled by an erasure, which removes the earlier entries’ detail', async () => {
    const member = await person('terms-erased', accepted('1.0', '41'))
    const { eraseEndpoint } = await import('../../src/users/endpoints/erase')
    const req = await createPayloadRequest({
      payload,
      user: {
        ...(await payload.create({
          collection: 'users',
          data: {
            email: `terms-eraser-${stamp}${STAFF_DOMAIN}`,
            name: 'Eraser',
            password: 'int-test-password-1',
          } as never,
          overrideAccess: true,
        })),
        collection: 'users',
      } as never,
    })
    req.routeParams = { id: String(member.id) }
    const response = await getAnswer(eraseEndpoint.handler(req))
    expect(response.status).toBe(200)
    const entries = await getEntries(member.id)
    expect(entries).toHaveLength(1)
    expect(entries[0]!.detail ?? null).toBeNull()
    expect(entries[0]!.detailErased).toBe(true)
  })
})

describe('a relationship to a closed account', () => {
  const stamp = Date.now().toString(36)
  const person = (name: string) =>
    payload.create({
      collection: 'users',
      data: {
        email: `${name}-closed-rel-${stamp}@example.test`,
        name,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
  const close = (id: number | string) =>
    payload.update({
      collection: 'users',
      data: { deletedAt: new Date().toISOString() } as never,
      id,
      overrideAccess: true,
    })
  const relate = (id: number | string, relatedUser: number | string) =>
    payload.update({
      collection: 'users',
      data: { relationships: [{ relatedUser, type: 'spouse' }] } as never,
      id,
      overrideAccess: true,
    })
  const read = (id: number | string) =>
    payload.findByID({
      collection: 'users',
      depth: 0,
      id,
      overrideAccess: true,
      trash: true,
    }) as Promise<{
      erasedAt?: null | string
      relationships?: { relatedUser: unknown }[] | null
    }>

  it('does not keep a closed account from being erased when its spouse is closed too', async () => {
    const { eraseAccount } = await import('../../src/account/erase-account')
    const ana = await person('ana')
    const ravi = await person('ravi')
    await relate(ana.id, ravi.id)
    await close(ravi.id)
    await close(ana.id)

    await eraseAccount({
      id: ana.id,
      payload,
      req: await createPayloadRequest({ payload }),
    })
    expect((await read(ana.id)).erasedAt).toBeTruthy()
    expect((await read(ravi.id)).relationships ?? []).toEqual([])
  })

  it('does not keep a merge from deleting a loser related to a closed account', async () => {
    const survivor = await person('survivor')
    const loser = await person('loser')
    const closed = await person('closed')
    await relate(loser.id, closed.id)
    await close(closed.id)

    await mergeUsers({
      loserId: String(loser.id),
      payload,
      req: await createPayloadRequest({ payload }),
      survivorId: String(survivor.id),
    })
    const found = await payload.find({
      collection: 'users',
      overrideAccess: true,
      trash: true,
      where: { id: { equals: loser.id } },
    })
    expect(found.docs).toEqual([])
    expect(
      ((await read(closed.id)).relationships ?? []).map((row) =>
        String(
          typeof row.relatedUser === 'object'
            ? (row.relatedUser as { id: unknown }).id
            : row.relatedUser,
        ),
      ),
    ).toEqual([String(survivor.id)])
  })

  it('is listed for the member and ended from their side', async () => {
    const ana = await person('ana-ends')
    const ravi = await person('ravi-ends')
    await relate(ana.id, ravi.id)
    await close(ravi.id)
    const endpoint = (path: string) =>
      (payload.collections.users!.config.endpoints || []).find(
        (candidate) => candidate.path === path,
      )!
    const asAna = async (data: Record<string, unknown>) => {
      const req = await createPayloadRequest({ payload })
      Object.assign(req, { data, user: { ...ana, collection: 'users' } })
      return req
    }
    const listed = (await endpoint('/related-people').handler(
      await asAna({}),
    )) as Response
    expect(await listed.json()).toEqual({
      people: [expect.objectContaining({ closed: true, id: ravi.id })],
    })
    const ended = (await endpoint('/end-relationship').handler(
      await asAna({ relatedUser: ravi.id, type: 'spouse' }),
    )) as Response
    expect(ended.status).toBe(200)
    expect((await read(ana.id)).relationships ?? []).toEqual([])
    expect((await read(ravi.id)).relationships ?? []).toEqual([])
  })
})

describe('reassigning records between profiles', () => {
  const stamp = Date.now().toString(36)
  const person = (name: string) =>
    payload.create({
      collection: 'users',
      data: {
        email: `${name}-reassign-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
  const document = (owner: number | string, name: string) =>
    payload.create({
      collection: 'user-documents',
      data: { owner, title: name } as never,
      file: {
        data: Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
          'base64',
        ),
        mimetype: 'image/png',
        name: `${name}-${stamp}.png`,
        size: 68,
      },
      overrideAccess: true,
    })
  const reassign = async (fromId: number | string, toUserId: unknown) => {
    const staff = await person(`staff-${Math.random().toString(36).slice(2)}`)
    await payload.update({
      collection: 'users',
      data: { email: `boss-${staff.id}${STAFF_DOMAIN}` } as never,
      id: staff.id,
      overrideAccess: true,
    })
    const req = await createPayloadRequest({ payload })
    Object.assign(req, {
      data: { reason: 'one person, two profiles', toUserId },
      routeParams: { id: fromId },
      user: {
        ...staff,
        collection: 'users',
        email: `boss-${staff.id}${STAFF_DOMAIN}`,
      },
    })
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/:id/reassign-records',
    )!
    return await getAnswer(endpoint.handler(req))
  }
  const count = (collection: 'twoFactors' | 'user-journal', user: unknown) =>
    payload
      .count({
        collection,
        overrideAccess: true,
        where: { user: { equals: user } },
      })
      .then(({ totalDocs }) => totalDocs)

  it("moves what the person holds, and leaves the account's journal and second factor", async () => {
    const from = await person('from')
    const to = await person('to')
    await payload.create({
      collection: 'twoFactors',
      data: { backupCodes: 'codes', secret: 'secret', user: from.id } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'user-journal',
      data: { event: 'closed', user: from.id } as never,
      overrideAccess: true,
    })
    const held = await document(from.id, 'kept')

    expect((await reassign(from.id, to.id)).status).toBe(200)

    const moved = await payload.findByID({
      collection: 'user-documents',
      depth: 0,
      id: held.id,
      overrideAccess: true,
    })
    expect(String(moved.owner)).toBe(String(to.id))
    expect(await count('twoFactors', from.id)).toBe(1)
    expect(await count('twoFactors', to.id)).toBe(0)
    const closedOnTo = await payload.count({
      collection: 'user-journal',
      overrideAccess: true,
      where: {
        and: [{ user: { equals: to.id } }, { event: { equals: 'closed' } }],
      },
    })
    expect(closedOnTo.totalDocs).toBe(0)
  })

  it('keeps nothing moved when a later step fails', async () => {
    const from = await person('from-fails')
    const to = await person('to-fails')
    const held = await document(from.id, 'stays')
    const create = payload.create.bind(payload)
    const spy = vi
      .spyOn(payload, 'create')
      .mockImplementation(((args: { collection: string }) =>
        args.collection === 'user-journal'
          ? Promise.reject(new Error('the journal is down'))
          : create(args as never)) as never)
    try {
      expect((await reassign(from.id, to.id)).status).toBe(500)
    } finally {
      spy.mockRestore()
    }
    const stayed = await payload.findByID({
      collection: 'user-documents',
      depth: 0,
      id: held.id,
      overrideAccess: true,
    })
    expect(String(stayed.owner)).toBe(String(from.id))
  })
})

describe('a journal entry staff add', () => {
  it('may be "other" and nothing the system writes, and is never marked erased', async () => {
    const stamp = Date.now().toString(36)
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `journaled-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const staff = {
      collection: 'users',
      email: `registrar-${stamp}${STAFF_DOMAIN}`,
      id: member.id,
    }
    const add = (data: Record<string, unknown>) =>
      payload.create({
        collection: 'user-journal',
        data: { user: member.id, ...data } as never,
        overrideAccess: false,
        user: staff as never,
      })

    for (const event of ['erased', 'erasure-warned', 'terms-accepted']) {
      await expect(add({ event })).rejects.toThrow()
    }
    const note = await add({
      detail: 'Called about a lost card.',
      detailErased: true,
      event: 'other',
    })
    expect(note).toMatchObject({ detailErased: false, event: 'other' })
  })
})

describe("an account's avatar", () => {
  it("is Google's profile photo or an image in the value, never another server's address", async () => {
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `avatar-${Date.now().toString(36)}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    // Better Auth's `/update-user` writes past access, so validation decides.
    const set = (image: string) =>
      payload.update({
        collection: 'users',
        data: { image } as never,
        id: member.id,
        overrideAccess: true,
      })
    await expect(set('https://tracker.example/pixel.gif')).rejects.toThrow()
    await expect(
      set('http://lh3.googleusercontent.com/a/photo'),
    ).rejects.toThrow()
    // Longer than the plugin stores, by one character.
    await expect(
      set(`data:image/png;base64,${'A'.repeat(8192 - 21)}`),
    ).rejects.toThrow()
    for (const image of [
      'https://lh3.googleusercontent.com/a/photo=s96-c',
      'data:image/png;base64,iVBORw0KGgoAAAAN',
    ]) {
      expect((await set(image)).image).toBe(image)
    }
  })

  describe('through Better Auth, under the `avatars` options', () => {
    // The head of a WebP file: `RIFF`, four bytes of length, `WEBP`.
    const UPLOADED = 'data:image/webp;base64,UklGRiQAAABXRUJQ'
    const FROM_GOOGLE = 'https://lh3.googleusercontent.com/a/photo=s96-c'
    // The longest `image` the plugin stores, counted in characters.
    const LIMIT = 8192
    const password = 'int-test-password-1'
    let sources: ResolvedProfileOptions['avatars']
    let saved: ResolvedProfileOptions['avatars']

    beforeAll(() => {
      sources = getProfileOptions(payload).avatars
      saved = { ...sources }
    })
    afterEach(() => {
      Object.assign(sources, saved)
    })

    /** Signs a new member in; returns their id and the session's headers. */
    const signIn = async () => {
      const auth = getAuth(payload)
      const email = `picture-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}@example.test`
      await auth.api.signUpEmail({
        body: {
          email,
          familyName: 'Example',
          givenName: 'Pat',
          name: '',
          password,
        },
      })
      const found = await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
      const member = await payload.update({
        collection: 'users',
        data: { emailVerified: true } as never,
        id: found.docs[0]!.id,
        overrideAccess: true,
      })
      const signedIn = await auth.api.signInEmail({
        body: { email, password },
        returnHeaders: true,
      })
      const headers = new Headers({
        cookie: signedIn.headers
          .getSetCookie()
          .map((each) => each.split(';')[0])
          .join('; '),
      })
      return { auth, headers, id: member.id }
    }
    const store = (id: number | string, image: null | string) =>
      payload.update({
        collection: 'users',
        data: { image } as never,
        id,
        overrideAccess: true,
      })

    it('refuses a new uploaded picture where the site shows none, and no other change', async () => {
      const { auth, headers, id } = await signIn()
      const updateUser = (body: Record<string, unknown>) =>
        auth.api.updateUser({ body: body as never, headers })
      const getStored = async () =>
        (
          (await payload.findByID({
            collection: 'users',
            depth: 0,
            id,
            overrideAccess: true,
          })) as unknown as { image?: null | string }
        ).image ?? null

      await expect(updateUser({ image: UPLOADED })).rejects.toMatchObject({
        body: { code: 'FAILED_TO_UPDATE_USER' },
      })
      expect(await getStored()).toBeNull()

      // An account that already holds one still saves its name, sends the
      // same picture back, and removes it.
      await store(id, UPLOADED)
      await updateUser({ name: 'Pat Example' })
      await updateUser({ image: UPLOADED, name: 'Pat Example' })
      expect(await getStored()).toBe(UPLOADED)
      await updateUser({ image: null })
      expect(await getStored()).toBeNull()

      sources.upload = true
      await updateUser({ image: UPLOADED })
      expect(await getStored()).toBe(UPLOADED)
    })

    it('takes a picture up to the limit and refuses a longer one, at a change and at a sign-up', async () => {
      const { auth, headers, id } = await signIn()
      const updateUser = (body: Record<string, unknown>) =>
        auth.api.updateUser({ body: body as never, headers })
      const getStored = async () =>
        (
          (await payload.findByID({
            collection: 'users',
            depth: 0,
            id,
            overrideAccess: true,
          })) as unknown as { image?: null | string }
        ).image ?? null
      const sized = (start: string, length: number) =>
        start + 'A'.repeat(length - start.length)
      // A picture's text comes in fours, so no picture is exactly at the
      // limit: the longest that fits is one character short of it.
      const atLimit = sized(UPLOADED, LIMIT - 1)
      const over = sized(UPLOADED, LIMIT + 3)
      sources.upload = true
      sources.social = true

      await expect(updateUser({ image: over })).rejects.toMatchObject({
        body: { code: 'FAILED_TO_UPDATE_USER' },
        statusCode: 400,
      })
      expect(await getStored()).toBeNull()
      await updateUser({ image: atLimit })
      expect(await getStored()).toBe(atLimit)

      // An address is held to the same length, to the character, and to
      // Google's own host.
      await expect(
        updateUser({ image: sized(`${FROM_GOOGLE}-`, LIMIT + 1) }),
      ).rejects.toMatchObject({ body: { code: 'FAILED_TO_UPDATE_USER' } })
      await updateUser({ image: sized(`${FROM_GOOGLE}-`, LIMIT) })
      expect(await getStored()).toBe(sized(`${FROM_GOOGLE}-`, LIMIT))
      await updateUser({ image: atLimit })
      await expect(
        updateUser({ image: 'https://tracker.example/pixel.gif' }),
      ).rejects.toThrow('The following field is invalid: Image')
      expect(await getStored()).toBe(atLimit)

      // A longer picture stored before the limit stays: the account still
      // saves its name, sends the same picture back, and removes it.
      const held = sized(UPLOADED, LIMIT + 7)
      await payload.db.updateOne({
        collection: 'users',
        data: { image: held },
        id,
      } as never)
      await updateUser({ name: 'Pat Example' })
      await updateUser({ image: held, name: 'Pat Example' })
      expect(await getStored()).toBe(held)
      await expect(updateUser({ image: over })).rejects.toMatchObject({
        body: { code: 'FAILED_TO_UPDATE_USER' },
      })
      await updateUser({ image: null })
      expect(await getStored()).toBeNull()

      // A sign-up can carry a picture too; the field's own validation holds it.
      const email = `sized-${Date.now().toString(36)}@example.test`
      await expect(
        auth.api.signUpEmail({
          body: {
            email,
            familyName: 'Example',
            givenName: 'Pat',
            image: over,
            name: '',
            password,
          },
        }),
      ).rejects.toMatchObject({ body: { code: 'FAILED_TO_CREATE_USER' } })
      const made = await payload.find({
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        where: { email: { equals: email } },
      })
      expect(made.totalDocs).toBe(0)
    })

    it('takes an uploaded picture only when its first bytes are those of the type it names', async () => {
      const { auth, headers, id } = await signIn()
      const updateUser = (body: Record<string, unknown>) =>
        auth.api.updateUser({ body: body as never, headers })
      const getStored = async () =>
        (
          (await payload.findByID({
            collection: 'users',
            depth: 0,
            id,
            overrideAccess: true,
          })) as unknown as { image?: null | string }
        ).image ?? null
      const encode = (bytes: number[]) => Buffer.from(bytes).toString('base64')
      const png = encode([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
      ])
      const jpeg = encode([
        0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1,
      ])
      const webp = encode([
        0x52, 0x49, 0x46, 0x46, 36, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
      ])
      const text = Buffer.from('<script>alert(1)</script>').toString('base64')
      sources.upload = true

      for (const image of [
        `data:image/png;base64,${text}`,
        `data:image/png;base64,${jpeg}`,
        `data:image/webp;base64,${png}`,
        `data:image/svg+xml;base64,${Buffer.from('<svg/>').toString('base64')}`,
        `data:image/gif;base64,${Buffer.from('GIF89a').toString('base64')}`,
      ]) {
        await expect(updateUser({ image }), image).rejects.toThrow(
          'The following field is invalid: Image',
        )
        expect(await getStored()).toBeNull()
      }
      for (const image of [
        `data:image/png;base64,${png}`,
        `data:image/jpeg;base64,${jpeg}`,
        `data:image/webp;base64,${webp}`,
      ]) {
        await updateUser({ image })
        expect(await getStored()).toBe(image)
      }

      // One stored before the bytes were checked stays: the account still
      // saves its name and sends the same picture back.
      const held = `data:image/png;base64,${text}`
      await payload.db.updateOne({
        collection: 'users',
        data: { image: held },
        id,
      } as never)
      await updateUser({ image: held, name: 'Pat Example' })
      expect(await getStored()).toBe(held)
    })

    it('names in the session only a picture whose source the site turned on', async () => {
      const { auth, headers, id } = await signIn()
      const getImage = async () =>
        (await auth.api.getSession({ headers }))?.user.image

      await store(id, FROM_GOOGLE)
      expect(await getImage()).toBeNull()
      sources.social = true
      expect(await getImage()).toBe(FROM_GOOGLE)

      await store(id, UPLOADED)
      expect(await getImage()).toBeNull()
      sources.upload = true
      expect(await getImage()).toBe(UPLOADED)
    })
  })
})

describe('a merge confirmed from both links at the same moment', () => {
  it('keeps both confirmations and is confirmed', async () => {
    const stamp = Date.now().toString(36)
    const confirm = async (id: number | string, token: string) => {
      const endpoint = (
        payload.collections['user-merge-requests']!.config.endpoints || []
      ).find((candidate) => candidate.path === '/:id/confirm')!
      const req = await createPayloadRequest({ payload })
      Object.assign(req, { data: { token }, routeParams: { id }, user: null })
      return await getAnswer(endpoint.handler(req))
    }
    const later = new Date(Date.now() + 60 * 60 * 1000).toISOString()
    for (const round of [1, 2, 3]) {
      const [survivor, loser] = await Promise.all(
        ['stays', 'goes'].map((side) =>
          payload.create({
            collection: 'users',
            data: {
              email: `${side}-${round}-both-${stamp}@example.test`,
              password: 'int-test-password-1',
            } as never,
            overrideAccess: true,
          }),
        ),
      )
      const request = await payload.create({
        collection: 'user-merge-requests',
        data: {
          loser: loser!.id,
          loserEmailSnapshot: loser!.email,
          loserTokenExpiresAt: later,
          loserTokenHash: hashToken(`loser-${round}-${stamp}`),
          status: 'pending',
          survivor: survivor!.id,
          survivorEmailSnapshot: survivor!.email,
          survivorTokenExpiresAt: later,
          survivorTokenHash: hashToken(`survivor-${round}-${stamp}`),
        } as never,
        overrideAccess: true,
      })
      const answers = await Promise.all([
        confirm(request.id, `survivor-${round}-${stamp}`),
        confirm(request.id, `loser-${round}-${stamp}`),
      ])
      expect(answers.map((answer) => answer.status)).toEqual([200, 200])
      const stored = (await payload.findByID({
        collection: 'user-merge-requests',
        depth: 0,
        id: request.id,
        overrideAccess: true,
      })) as {
        loserConfirmedAt?: null | string
        status: string
        survivorConfirmedAt?: null | string
      }
      expect(stored.survivorConfirmedAt).toBeTruthy()
      expect(stored.loserConfirmedAt).toBeTruthy()
      expect(stored.status).toBe('confirmed')
    }
  })
})

describe('an erased account', () => {
  it('is not restored from the trash, even by staff', async () => {
    const { eraseAccount } = await import('../../src/account/erase-account')
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `restored-${Date.now().toString(36)}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    await eraseAccount({
      id: member.id,
      payload,
      req: await createPayloadRequest({ payload }),
    })
    await expect(
      payload.update({
        collection: 'users',
        data: { deletedAt: null } as never,
        id: member.id,
        overrideAccess: false,
        trash: true,
        user: {
          collection: 'users',
          email: `restorer${STAFF_DOMAIN}`,
          id: member.id,
        } as never,
      }),
    ).rejects.toThrow()
    const stored = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: member.id,
      overrideAccess: true,
      trash: true,
    })
    expect(stored.deletedAt).toBeTruthy()
  })
})

describe("two writes to an account's addresses at once", () => {
  it('keep both rows', async () => {
    const stamp = Date.now().toString(36)
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `rows-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const added = (address: string) =>
      updateEmailRows({
        mutate: (rows) => [...rows, { address, isPrimary: false }],
        payload,
        userId: member.id,
      })
    await Promise.all([
      added(`first-${stamp}@example.test`),
      added(`second-${stamp}@example.test`),
      added(`third-${stamp}@example.test`),
    ])
    const stored = await payload.findByID({
      collection: 'users',
      depth: 0,
      id: member.id,
      overrideAccess: true,
    })
    expect(
      (stored.emails ?? []).map((row: { address: string }) => row.address),
    ).toEqual(
      expect.arrayContaining([
        `first-${stamp}@example.test`,
        `second-${stamp}@example.test`,
        `third-${stamp}@example.test`,
      ]),
    )
  })
})

describe("two writes to an account's phone numbers at once", () => {
  it('keep both changes', async () => {
    const stamp = Date.now().toString(36)
    const numbers = ['+13125550141', '+13125550142', '+13125550143']
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `phone-rows-${stamp}@example.test`,
        password: 'int-test-password-1',
        phones: numbers.map((number) => ({ number })),
      } as never,
      overrideAccess: true,
    })
    const asked = new Date().toISOString()
    await Promise.all(
      numbers.map(async (number) =>
        updatePhoneRows({
          mutate: (rows) =>
            rows.map((row) =>
              row.number === number
                ? { ...row, verificationRequestedAt: asked }
                : row,
            ),
          payload,
          req: await createPayloadRequest({ payload }),
          userId: member.id,
        }),
      ),
    )
    const stored = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: member.id,
      overrideAccess: true,
    })) as { phones?: { verificationRequestedAt?: null | string }[] }
    expect(
      (stored.phones ?? []).map((row) => Boolean(row.verificationRequestedAt)),
    ).toEqual([true, true, true])
  })
})

describe('a merge request a side did not confirm in time', () => {
  it('is marked expired by the daily purge, and one still open is not', async () => {
    const stamp = Date.now().toString(36)
    const past = new Date(Date.now() - 60_000).toISOString()
    const future = new Date(Date.now() + 60 * 60_000).toISOString()
    const users = await Promise.all(
      ['a', 'b', 'c', 'd'].map((name) =>
        payload.create({
          collection: 'users',
          data: {
            email: `merge-purge-${name}-${stamp}@example.test`,
            password: 'int-test-password-1',
          } as never,
          overrideAccess: true,
        }),
      ),
    )
    const request = (
      survivor: { email: string; id: number | string },
      loser: { email: string; id: number | string },
      loserTokenExpiresAt: string,
    ) =>
      payload.create({
        collection: 'user-merge-requests',
        data: {
          loser: loser.id,
          loserEmailSnapshot: loser.email,
          loserTokenExpiresAt,
          loserTokenHash: `l-${loser.id}`,
          status: 'pending',
          survivor: survivor.id,
          survivorConfirmedAt: past,
          survivorEmailSnapshot: survivor.email,
          survivorTokenExpiresAt: past,
          survivorTokenHash: `s-${survivor.id}`,
        } as never,
        overrideAccess: true,
      })
    const dead = await request(users[0]!, users[1]!, past)
    const open = await request(users[2]!, users[3]!, future)

    const { deleteExpired } = await import('../../src/account/delete-expired')
    await deleteExpired(payload)

    const status = async (id: number | string) =>
      (
        (await payload.findByID({
          collection: 'user-merge-requests',
          depth: 0,
          id,
          overrideAccess: true,
        })) as { status: string }
      ).status
    expect(await status(dead.id)).toBe('expired')
    expect(await status(open.id)).toBe('pending')
  })
})

describe("a minor's restriction", () => {
  it('is lifted by the daily purge once the account is of age, and kept until then', async () => {
    const { getProfileOptions } = await import('../../src/options')
    const options = getProfileOptions(payload)
    const keys = options.crypto.encryptionKeys as string[]
    keys.push('k'.repeat(32))
    options.memberPolicy.collectBirthdate = true
    try {
      const stamp = Date.now().toString(36)
      const born = (years: number) => {
        const day = new Date()
        day.setUTCFullYear(day.getUTCFullYear() - years)
        day.setUTCDate(day.getUTCDate() - 1)
        return day.toISOString().slice(0, 10)
      }
      const account = async (name: string, birthdate: string) => {
        const user = await payload.create({
          collection: 'users',
          data: {
            email: `${name}-age-${stamp}@example.test`,
            password: 'int-test-password-1',
          } as never,
          overrideAccess: true,
        })
        await payload.update({
          collection: 'users',
          data: { birthdate } as never,
          id: user.id,
          overrideAccess: true,
        })
        return user
      }
      const grown = await account('grown', born(19))
      // Restricted when the birthdate was given, two years ago.
      await payload.update({
        collection: 'users',
        data: { minorRestrictedAt: new Date().toISOString() } as never,
        id: grown.id,
        overrideAccess: true,
      })
      const young = await account('young', born(17))
      const restrictedAt = async (id: number | string) =>
        (
          (await payload.findByID({
            collection: 'users',
            depth: 0,
            id,
            overrideAccess: true,
          })) as { minorRestrictedAt?: null | string }
        ).minorRestrictedAt ?? null
      expect(await restrictedAt(young.id)).toBeTruthy()

      const { deleteExpired } = await import('../../src/account/delete-expired')
      await deleteExpired(payload)

      expect(await restrictedAt(grown.id)).toBeNull()
      expect(await restrictedAt(young.id)).toBeTruthy()
      const lifted = await payload.find({
        collection: 'user-journal',
        overrideAccess: true,
        where: {
          and: [
            { user: { equals: grown.id } },
            { event: { equals: 'age-restriction-lifted' } },
          ],
        },
      })
      expect(lifted.docs).toHaveLength(1)
      expect(lifted.docs[0]!.detail).not.toContain(born(19).slice(0, 4))
    } finally {
      keys.pop()
      options.memberPolicy.collectBirthdate = false
    }
  })
})

describe('the sign-in records in a data export', () => {
  it('has their sign-ins, providers and passkeys, never a token or key', async () => {
    const stamp = Date.now().toString(36)
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `export-signins-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const later = new Date(Date.now() + 60 * 60_000).toISOString()
    await payload.create({
      collection: 'sessions',
      data: {
        expiresAt: later,
        ipAddress: '203.0.113.7',
        token: `session-token-${stamp}`,
        user: member.id,
        userAgent: 'Test browser',
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'accounts',
      data: {
        accessToken: `access-token-${stamp}`,
        accountId: `google-${stamp}`,
        providerId: 'google',
        user: member.id,
      } as never,
      overrideAccess: true,
    })
    await payload.create({
      collection: 'passkeys',
      data: {
        counter: 0,
        credentialID: `credential-${stamp}`,
        deviceType: 'singleDevice',
        name: 'Office key',
        publicKey: `public-key-${stamp}`,
        user: member.id,
      } as never,
      overrideAccess: true,
    })
    const endpoint = (payload.collections.users!.config.endpoints || []).find(
      (candidate) => candidate.path === '/export-data',
    )!
    const req = await createPayloadRequest({ payload })
    Object.assign(req, { user: { ...member, collection: 'users' } })
    const text = await (await getAnswer(endpoint.handler(req))).text()
    const file = JSON.parse(text) as {
      records: Record<string, Record<string, unknown>[]>
    }

    expect(file.records.sessions).toEqual([
      expect.objectContaining({
        ipAddress: '203.0.113.7',
        userAgent: 'Test browser',
      }),
    ])
    expect(file.records.accounts).toEqual([
      expect.objectContaining({ providerId: 'google' }),
    ])
    expect(file.records.passkeys).toEqual([
      expect.objectContaining({ name: 'Office key' }),
    ])
    for (const secret of [
      `access-token-${stamp}`,
      `session-token-${stamp}`,
      `public-key-${stamp}`,
      'int-test-password-1',
    ]) {
      expect(text).not.toContain(secret)
    }
    expect(text).not.toMatch(/scrypt\$/)
  })
})

describe('the write that erases or memorializes an account', () => {
  it("still carries every address the account held, for another plugin's hook", async () => {
    const { eraseAccount } = await import('../../src/account/erase-account')
    const stamp = Date.now().toString(36)
    const seen: Record<string, string[]> = {}
    const hook = ({
      data,
      originalDoc,
    }: {
      data: { erasedAt?: unknown; memorializedAt?: unknown }
      originalDoc?: { emails?: { address: string }[]; id: unknown }
    }) => {
      if (originalDoc && (data.erasedAt || data.memorializedAt)) {
        seen[String(originalDoc.id)] = (originalDoc.emails ?? []).map(
          (row) => row.address,
        )
      }
      return data
    }
    const hooks = payload.collections.users!.config.hooks.beforeChange
    hooks.push(hook as never)
    try {
      const account = async (name: string) => {
        const user = await payload.create({
          collection: 'users',
          data: {
            email: `${name}-every-${stamp}@example.test`,
            password: 'int-test-password-1',
          } as never,
          overrideAccess: true,
        })
        await payload.update({
          collection: 'users',
          data: {
            emails: [
              { address: user.email, isPrimary: true },
              { address: `${name}-second-${stamp}@example.test` },
            ],
          } as never,
          id: user.id,
          overrideAccess: true,
        })
        return user
      }
      const erased = await account('erased')
      await eraseAccount({
        id: erased.id,
        payload,
        req: await createPayloadRequest({ payload }),
      })
      const remembered = await account('remembered')
      const steward = await payload.create({
        collection: 'users',
        data: {
          email: `steward-${stamp}${STAFF_DOMAIN}`,
          password: 'int-test-password-1',
        } as never,
        overrideAccess: true,
      })
      const endpoint = (payload.collections.users!.config.endpoints || []).find(
        (candidate) => candidate.path === '/:id/memorialize',
      )!
      const req = await createPayloadRequest({ payload })
      Object.assign(req, {
        data: {},
        routeParams: { id: remembered.id },
        user: { ...steward, collection: 'users' },
      })
      expect((await getAnswer(endpoint.handler(req))).status).toBe(200)

      for (const [user, name] of [
        [erased, 'erased'],
        [remembered, 'remembered'],
      ] as const) {
        expect(seen[String(user.id)]).toEqual(
          expect.arrayContaining([
            `${name}-every-${stamp}@example.test`,
            `${name}-second-${stamp}@example.test`,
          ]),
        )
      }
    } finally {
      hooks.splice(hooks.indexOf(hook as never), 1)
    }
  })
})

describe('a name part or an address part', () => {
  it('is stored without control or direction characters, and refused past its length', async () => {
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `parts-${Date.now().toString(36)}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const save = (data: Record<string, unknown>) =>
      payload.update({
        collection: 'users',
        data: data as never,
        id: member.id,
        overrideAccess: true,
      })
    const named = await save({
      familyName: 'Doe',
      givenName: ' Ana\u202E\nMaria ',
    })
    expect(named.givenName).toBe('Ana Maria')
    await expect(save({ givenName: 'a'.repeat(101) })).rejects.toThrow()
    await expect(
      save({
        addresses: [
          {
            locality: 'Eastfield',
            country: 'US',
            postalCode: '43004',
            region: 'OH',
            streetAddress: 'a'.repeat(201),
          },
        ],
      }),
    ).rejects.toThrow()
    await expect(
      save({
        addresses: [
          {
            country: 'AG',
            postalCode: '1'.repeat(21),
            streetAddress: '1 Main',
          },
        ],
      }),
    ).rejects.toThrow()
  })
})

describe('an address written outside the member’s page', () => {
  it("is held to its country's rules: the state as its code, every required part, the postal code in capitals", async () => {
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `address-rules-${Date.now().toString(36)}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const save = (address: Record<string, unknown>) =>
      payload.update({
        collection: 'users',
        data: { addresses: [address] } as never,
        id: member.id,
        overrideAccess: true,
      })
    const saved = await save({
      locality: 'Springfield',
      country: 'US',
      postalCode: '62701',
      region: 'Illinois',
      streetAddress: '1 State St',
    })
    expect(saved.addresses?.[0]).toMatchObject({ region: 'IL' })
    const british = await save({
      locality: 'Eastfield',
      country: 'GB',
      postalCode: ' ab1 2xy',
      streetAddress: '12 Station Road',
    })
    expect(british.addresses?.[0]).toMatchObject({ postalCode: 'AB1 2XY' })
    await expect(
      save({ country: 'US', postalCode: '62701', streetAddress: '1 State St' }),
    ).rejects.toThrow()
    await expect(
      save({
        locality: 'Springfield',
        country: 'US',
        postalCode: '62701',
        region: 'Atlantis',
        streetAddress: '1 State St',
      }),
    ).rejects.toThrow()
  })
})

describe("an address's verdict", () => {
  it('is cleared when the member changes the address after it, and kept otherwise', async () => {
    const stamp = Date.now().toString(36)
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `verdict-${stamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const home = {
      locality: 'Springfield',
      country: 'US',
      postalCode: '62701',
      region: 'IL',
      streetAddress: '1 State St',
    }
    const stamped = await payload.update({
      collection: 'users',
      data: {
        addresses: [
          {
            ...home,
            addressValidationCheckedAt: new Date().toISOString(),
            addressValidationStatus: 'confirmed',
          },
        ],
      } as never,
      id: member.id,
      overrideAccess: true,
    })
    const rowId = stamped.addresses![0]!.id
    const asMember = (address: Record<string, unknown>) =>
      payload.update({
        collection: 'users',
        data: { addresses: [{ id: rowId, ...address }] } as never,
        id: member.id,
        overrideAccess: false,
        user: { ...member, collection: 'users' } as never,
      })
    const verdict = async () =>
      (
        (await payload.findByID({
          collection: 'users',
          depth: 0,
          id: member.id,
          overrideAccess: true,
        })) as { addresses?: { addressValidationStatus?: null | string }[] }
      ).addresses?.[0]?.addressValidationStatus ?? null

    await asMember({ ...home, label: 'Home' })
    expect(await verdict()).toBe('confirmed')
    await asMember({ ...home, streetAddress: '2 State St' })
    expect(await verdict()).toBeNull()
  })
})

describe('deleting an account for good', () => {
  it('is refused to a person until the account is erased, and let through after', async () => {
    const deleteStamp = Date.now().toString(36)
    const staff = await payload.create({
      collection: 'users',
      data: {
        email: `deleter-${deleteStamp}${STAFF_DOMAIN}`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const member = await payload.create({
      collection: 'users',
      data: {
        email: `deleted-${deleteStamp}@example.test`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    const deleteAsStaff = () =>
      payload.delete({
        collection: 'users',
        id: member.id,
        overrideAccess: true,
        user: staff,
      })

    await expect(deleteAsStaff()).rejects.toThrow(/Erase this account/)
    await payload.db.updateOne({
      collection: 'users',
      data: { erasedAt: new Date().toISOString() },
      id: member.id,
      returning: false,
    })
    await deleteAsStaff()
    expect(
      await payload.findByID({
        collection: 'users',
        disableErrors: true,
        id: member.id,
        overrideAccess: true,
        trash: true,
      }),
    ).toBeNull()
  })
})
