import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { MergeAbortedError, mergeUsers } from '../src/account/merge-users'
import { getUserRecordFields } from '../src/account/records-registry'

// `mergeUsers` against a small in-memory store rather than a mock per call:
// its steps read each other's writes across several collections, so the
// tests assert on the state that results ("the donation belongs to the
// survivor"), which survives a refactor that keeps the behavior.
// `getUserRecordFields` is mocked, as in `reassign-records.test.ts`: it reads
// the Payload config, which is not this file's to exercise.

// The fake store keeps no transaction and locks no row; that the steps
// share one is the integration suite's to show.
vi.mock('@pravahaone/shared/payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pravahaone/shared/payload')>()),
  lockRow: async () => undefined,
  withTransaction: (_req: unknown, work: () => Promise<unknown>) => work(),
}))

// The scan is the test's; the repoint is the module's own.
vi.mock('../src/account/records-registry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/account/records-registry')>()),
  getUserRecordFields: vi.fn(),
}))

const mockedUserRecordFields = getUserRecordFields as unknown as ReturnType<
  typeof vi.fn
>

type Doc = { id: string } & Record<string, unknown>
type Store = Record<string, Doc[]> & { users: Doc[] }
type WhereEquals = Record<string, { equals: unknown }>

const matcherFor = (where: WhereEquals | undefined) => {
  if (!where) return () => true

  const [field, cond] = Object.entries(where)[0]!

  return (doc: Doc): boolean => {
    if (field.includes('.')) {
      const [arrayField, subField] = field.split('.')
      const arr =
        (doc[arrayField!] as Record<string, unknown>[] | undefined) ?? []
      return arr.some((entry) => entry?.[subField!] === cond.equals)
    }
    return doc[field] === cond.equals
  }
}

/**
 * A store just real enough for `mergeUsers`: `find`, `findOne` and `findByID` return
 * deep copies, as a real response is, and `update` and `delete` change the
 * store's own objects, so every write goes through a call.
 */
const createFakePayload = (store: Store) => {
  const findByID = vi.fn(
    async ({ collection, id }: { collection: string; id: string }) => {
      const doc = (store[collection] ?? []).find(
        (candidate) => candidate.id === id,
      )
      if (!doc) throw new Error(`not found: ${collection}/${id}`)
      return structuredClone(doc)
    },
  )

  const find = vi.fn(
    async ({
      collection,
      limit,
      where,
    }: {
      collection: string
      limit?: number
      where?: WhereEquals
    }) => {
      const matched = (store[collection] ?? []).filter(matcherFor(where))
      const docs = typeof limit === 'number' ? matched.slice(0, limit) : matched
      return {
        docs: docs.map((doc) => structuredClone(doc)),
        totalDocs: matched.length,
      }
    },
  )

  const findOne = vi.fn(
    async (args: { collection: string; where?: WhereEquals }) =>
      (await find({ ...args, limit: 1 })).docs[0] ?? null,
  )

  const count = vi.fn(
    async ({
      collection,
      where,
    }: {
      collection: string
      where?: WhereEquals
    }) => {
      const matched = (store[collection] ?? []).filter(matcherFor(where))
      return { totalDocs: matched.length }
    },
  )

  const update = vi.fn(
    async ({
      collection,
      data,
      id,
      where,
    }: {
      collection: string
      data: Record<string, unknown>
      id?: string
      where?: WhereEquals
    }) => {
      store[collection] = store[collection] ?? []

      if (id) {
        const doc = store[collection].find((candidate) => candidate.id === id)
        if (doc) Object.assign(doc, data)
        return { doc: doc ? structuredClone(doc) : undefined }
      }

      const matched = store[collection].filter(matcherFor(where))
      for (const doc of matched) Object.assign(doc, data)
      return { docs: matched.map((doc) => structuredClone(doc)), errors: [] }
    },
  )

  const del = vi.fn(
    async ({ collection, id }: { collection: string; id: string }) => {
      store[collection] = (store[collection] ?? []).filter(
        (candidate) => candidate.id !== id,
      )
      return { id }
    },
  )

  return {
    collections: {},
    count,
    delete: del,
    find,
    findByID,
    findOne,
    update,
  }
}

const makeUser = (
  overrides: Partial<Doc> & { id: string; email: string },
): Doc => ({
  addresses: [],
  emails: [],
  phones: [],
  relationships: [],
  grants: [],
  termsAcceptedAt: null,
  termsAcceptedVersion: null,
  ...overrides,
})

const run = async (store: Store, survivorId: string, loserId: string) => {
  const payload = createFakePayload(store)
  const req = { context: {} } as never

  return {
    payload,
    result: await mergeUsers({
      loserId,
      payload: payload as never,
      req,
      survivorId,
    }),
  }
}

beforeEach(() => {
  mockedUserRecordFields.mockReturnValue([])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('mergeUsers: field-conflict rules', () => {
  it('carries none of the loser’s roles: only a superuser assigns one, and a merge is not one', async () => {
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          grants: [{ role: 'content:administrator' }],
        }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          grants: [{ role: 'core:superuser' }, { role: 'content:author' }],
        }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.grants).toEqual([{ role: 'content:administrator' }])
    // What the loser held is shown, to grant again if it should stand.
    expect(result.fieldDifferences).toContainEqual({
      field: 'grants',
      loser: ['core:superuser', 'content:author'],
      survivor: ['content:administrator'],
    })
  })

  it('carries none of the loser’s tiers, and shows them to set again', async () => {
    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com', tiers: ['member'] }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          tiers: ['volunteer', 'coordinator'],
        }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.tiers).toEqual(['member'])
    expect(result.fieldDifferences).toContainEqual({
      field: 'tiers',
      loser: ['volunteer', 'coordinator'],
      survivor: ['member'],
    })
  })

  it('leaves the survivor’s own roles as they were', async () => {
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          grants: [{ role: 'core:superuser' }],
        }),
        makeUser({ id: 'l', email: 'l@x.com', grants: [] }),
      ],
    }

    await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.grants).toEqual([{ role: 'core:superuser' }])
  })

  it('keeps the EARLIER terms acceptance, from either side', async () => {
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          termsAcceptedAt: '2026-06-01T00:00:00.000Z',
          termsAcceptedVersion: 'v2',
        }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          termsAcceptedAt: '2026-01-01T00:00:00.000Z',
          termsAcceptedVersion: 'v1',
        }),
      ],
    }

    await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.termsAcceptedVersion).toBe('v1')
    expect(survivor.termsAcceptedAt).toBe('2026-01-01T00:00:00.000Z')
  })

  it("keeps the survivor's own (later) acceptance when it is in fact earlier", async () => {
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          termsAcceptedAt: '2026-01-01T00:00:00.000Z',
          termsAcceptedVersion: 'v1',
        }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          termsAcceptedAt: '2026-06-01T00:00:00.000Z',
          termsAcceptedVersion: 'v2',
        }),
      ],
    }

    await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.termsAcceptedVersion).toBe('v1')
  })

  it("fills in the loser's acceptance when the survivor never accepted at all", async () => {
    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          termsAcceptedAt: '2026-06-01T00:00:00.000Z',
          termsAcceptedVersion: 'v2',
        }),
      ],
    }

    await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.termsAcceptedVersion).toBe('v2')
  })
})

describe('mergeUsers: accounts, passkeys, sign-in methods', () => {
  it("moves every one of the loser's accounts and passkeys, unconditionally", async () => {
    const store: Store = {
      accounts: [
        { id: 'a1', providerId: 'google', user: 'l' },
        { id: 'a2', providerId: 'credential', user: 's' },
      ],
      passkeys: [{ id: 'p1', user: 'l' }],
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    expect(store.accounts!.find((doc) => doc.id === 'a1')!.user).toBe('s')
    expect(store.passkeys!.find((doc) => doc.id === 'p1')!.user).toBe('s')
    expect(result.repointed).toEqual(
      expect.arrayContaining([
        expect.stringContaining('accounts'),
        expect.stringContaining('passkeys'),
      ]),
    )
  })
})

describe('mergeUsers, twoFactors: conditional, survivor wins if it already has one', () => {
  it('moves the twoFactors row over when the survivor has none, and flips twoFactorEnabled', async () => {
    const store: Store = {
      twoFactors: [{ id: 't1', user: 'l' }],
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    expect(store.twoFactors!.find((doc) => doc.id === 't1')!.user).toBe('s')
    expect(store.users.find((doc) => doc.id === 's')!.twoFactorEnabled).toBe(
      true,
    )
    expect(result.repointed).toEqual(
      expect.arrayContaining([expect.stringContaining('moved to survivor')]),
    )
  })

  it("discards the loser's twoFactors row when the survivor already has one enrolled", async () => {
    const store: Store = {
      twoFactors: [
        { id: 't-survivor', user: 's' },
        { id: 't-loser', user: 'l' },
      ],
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    // Left on the loser, for `deleteAuthRecords` to remove with it.
    expect(store.twoFactors!.find((doc) => doc.id === 't-loser')!.user).toBe(
      'l',
    )
    expect(result.discarded).toEqual(
      expect.arrayContaining([expect.stringContaining('twoFactors')]),
    )
  })
})

describe('mergeUsers, users.emails: always folded in as secondary', () => {
  it("moves every one of the loser's addresses, forcing isPrimary false even if it was the loser's primary, and never carries a revert token", async () => {
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          emails: [{ id: 'e0', address: 's@x.com', isPrimary: true }],
        }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          emails: [
            {
              id: 'e1',
              address: 'l@x.com',
              isPrimary: true,
              revertTokenHash: 'tok',
              revertTokenExpiresAt: '2099-01-01T00:00:00.000Z',
            },
            {
              id: 'e2',
              address: 'l2@x.com',
              isPrimary: false,
              provider: 'google',
            },
          ],
        }),
      ],
    }

    await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    const emails = survivor.emails as Record<string, unknown>[]

    // Survivor's own primary untouched and still the only primary.
    expect(emails.filter((row) => row.isPrimary)).toEqual([
      expect.objectContaining({ address: 's@x.com' }),
    ])
    expect(emails).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          address: 'l@x.com',
          isPrimary: false,
          revertTokenHash: null,
          revertTokenExpiresAt: null,
        }),
        expect.objectContaining({
          address: 'l2@x.com',
          isPrimary: false,
          provider: 'google',
        }),
      ]),
    )
    expect(emails).toHaveLength(3)
  })

  it('clears the loser BEFORE extending the survivor: the order the unique index on address requires', async () => {
    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com', emails: [] }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          emails: [{ id: 'e1', address: 'l@x.com', isPrimary: true }],
        }),
      ],
    }
    const { payload } = await run(store, 's', 'l')

    const emailWrites = payload.update.mock.calls
      .map(([args]) => args as { data: Record<string, unknown>; id?: string })
      .filter((args) => 'emails' in args.data)
      .map((args) => args.id)

    expect(emailWrites).toEqual(['l', 's'])
  })

  it('leaves a survivor untouched when the loser has no addresses', async () => {
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          emails: [{ id: 'e0', address: 's@x.com', isPrimary: true }],
        }),
        makeUser({ id: 'l', email: 'l@x.com', emails: [] }),
      ],
    }
    const { payload } = await run(store, 's', 'l')

    expect(
      payload.update.mock.calls.some(
        ([args]) =>
          'emails' in (args as { data: Record<string, unknown> }).data,
      ),
    ).toBe(false)
  })
})

describe('mergeUsers: relationships', () => {
  it("folds a loser edge the survivor didn't have, deduping one the survivor already had", async () => {
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          relationships: [{ relatedUser: 'existing', type: 'knows' }],
        }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          relationships: [
            { relatedUser: 'new-friend', type: 'knows' },
            // Already on the survivor under the same type - not duplicated.
            { relatedUser: 'existing', type: 'knows' },
          ],
        }),
      ],
    }

    await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    const rels = survivor.relationships as {
      relatedUser: string
      type: string
    }[]
    expect(rels).toHaveLength(2)
    expect(rels.map((entry) => entry.relatedUser).sort()).toEqual([
      'existing',
      'new-friend',
    ])
  })

  it('drops a loser edge that points at the survivor itself, rather than repointing it to a self-edge', async () => {
    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          relationships: [{ relatedUser: 's', type: 'knows' }],
        }),
      ],
    }

    await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.relationships).toEqual([])
  })

  it('repoints a THIRD user who points at the loser onto the survivor', async () => {
    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
        makeUser({
          id: 'third',
          email: 'third@x.com',
          relationships: [{ relatedUser: 'l', type: 'colleague' }],
        }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    const third = store.users.find((doc) => doc.id === 'third')!
    expect(third.relationships).toEqual([
      { relatedUser: 's', type: 'colleague' },
    ])
    expect(result.repointed).toEqual(
      expect.arrayContaining([expect.stringContaining('repointed on 1 other')]),
    )
  })

  it("drops the third user's edge to the loser instead of duplicating when they already point at the survivor too", async () => {
    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
        makeUser({
          id: 'third',
          email: 'third@x.com',
          relationships: [
            { relatedUser: 's', type: 'colleague' },
            { relatedUser: 'l', type: 'colleague' },
          ],
        }),
      ],
    }

    await run(store, 's', 'l')

    const third = store.users.find((doc) => doc.id === 'third')!
    expect(third.relationships).toEqual([
      { relatedUser: 's', type: 'colleague' },
    ])
  })

  it("drops the SURVIVOR's own edge pointing at the loser, rather than leaving a self-edge", async () => {
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          relationships: [{ relatedUser: 'l', type: 'sibling' }],
        }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }

    await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.relationships).toEqual([])
  })
})

describe('mergeUsers: the generic, registry-derived repoint', () => {
  it('repoints every {collection, field} the registry names, e.g. donations', async () => {
    mockedUserRecordFields.mockReturnValue([
      { collection: 'donations', field: 'donor' },
    ])

    const store: Store = {
      donations: [
        { amount: 5000, donor: 'l', id: 'd1' },
        { amount: 2500, donor: 's', id: 'd2' },
      ],
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    expect(store.donations!.find((doc) => doc.id === 'd1')!.donor).toBe('s')
    expect(store.donations!.find((doc) => doc.id === 'd2')!.donor).toBe('s')
    expect(result.repointed).toEqual(
      expect.arrayContaining([expect.stringContaining('donations.donor')]),
    )
  })

  it('never blindly re-repoints twoFactors even if the registry names it too', async () => {
    // `twoFactors` has its own conditional step; the generic loop moving it
    // too would give a survivor who has 2FA the loser's row as well.
    mockedUserRecordFields.mockReturnValue([
      { collection: 'twoFactors', field: 'user' },
    ])

    const store: Store = {
      twoFactors: [
        { id: 't-survivor', user: 's' },
        { id: 't-loser', user: 'l' },
      ],
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }

    await run(store, 's', 'l')

    expect(store.twoFactors!.find((doc) => doc.id === 't-loser')!.user).toBe(
      'l',
    )
  })
})

describe('mergeUsers, the profile: filled where empty, recorded where it differs', () => {
  it("fills a value the survivor lacks from the loser's", async () => {
    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com', timezone: null }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          birthdate: '1980-02-03',
          timezone: 'Asia/Kolkata',
        }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.timezone).toBe('Asia/Kolkata')
    expect(survivor.birthdate).toBe('1980-02-03')
    expect(result.fieldDifferences).toEqual([])
  })

  it("keeps the survivor's value where both differ, and records the loser's", async () => {
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          familyName: 'Rivers',
          givenName: 'Sam',
        }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          familyName: 'Rivers-Hale',
          givenName: 'Sam',
        }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    expect(store.users.find((doc) => doc.id === 's')!.familyName).toBe('Rivers')
    expect(result.fieldDifferences).toEqual([
      { field: 'familyName', loser: 'Rivers-Hale', survivor: 'Rivers' },
    ])
  })

  it("adds the loser's postal addresses and phones the survivor lacks, never as primary", async () => {
    const home = {
      locality: 'Anytown',
      country: 'US',
      isPrimary: true,
      postalCode: '10001',
      streetAddress: '1 Main St',
    }
    const store: Store = {
      users: [
        makeUser({
          id: 's',
          email: 's@x.com',
          addresses: [{ ...home, id: 'a-s' }],
          phones: [{ id: 'p-s', isPrimary: true, number: '+15550001' }],
        }),
        makeUser({
          id: 'l',
          email: 'l@x.com',
          addresses: [
            { ...home, id: 'a-l1', streetAddress: '1 MAIN ST ' },
            { ...home, id: 'a-l2', streetAddress: '9 Main St' },
          ],
          phones: [
            { id: 'p-l1', isPrimary: true, number: '+15550001' },
            {
              id: 'p-l2',
              isPrimary: true,
              number: '+15550002',
              verified: true,
            },
          ],
        }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    const survivor = store.users.find((doc) => doc.id === 's')!
    expect(survivor.addresses).toEqual([
      { ...home, id: 'a-s' },
      { ...home, isPrimary: false, streetAddress: '9 Main St' },
    ])
    expect(survivor.phones).toEqual([
      { id: 'p-s', isPrimary: true, number: '+15550001' },
      { isPrimary: false, number: '+15550002', verified: true },
    ])
    expect(result.repointed).toEqual(
      expect.arrayContaining([
        'phones: 1 number(s), not primary',
        'addresses: 1 postal address(es)',
      ]),
    )
  })

  it("drops the loser's password where the survivor has one, else re-keys it", async () => {
    const both: Store = {
      accounts: [
        { id: 'c-s', providerId: 'credential', accountId: 's', user: 's' },
        { id: 'c-l', providerId: 'credential', accountId: 'l', user: 'l' },
      ],
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }
    await run(both, 's', 'l')
    expect(both.accounts!.map((row) => row.id)).toEqual(['c-s'])

    const loserOnly: Store = {
      accounts: [
        { id: 'c-l', providerId: 'credential', accountId: 'l', user: 'l' },
      ],
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }
    await run(loserOnly, 's', 'l')
    expect(loserOnly.accounts).toEqual([
      { id: 'c-l', providerId: 'credential', accountId: 's', user: 's' },
    ])
  })
})

describe('mergeUsers: the loser is deleted last, and only on full success', () => {
  it('hard-deletes the loser only after every repoint step succeeds', async () => {
    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }

    const { result } = await run(store, 's', 'l')

    expect(store.users.some((doc) => doc.id === 'l')).toBe(false)
    expect(result.loserEmail).toBe('l@x.com')
    expect(result.survivorId).toBe('s')
  })

  it('⚠️ never deletes the loser when a step throws, and names the step', async () => {
    mockedUserRecordFields.mockReturnValue([
      { collection: 'donations', field: 'donor' },
    ])

    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }

    const payload = createFakePayload(store)
    payload.update.mockImplementation(async (args: { collection: string }) => {
      if (args.collection === 'donations') {
        throw new Error('simulated failure repointing donations')
      }
      return { docs: [], errors: [] }
    })

    await expect(
      mergeUsers({
        loserId: 'l',
        payload: payload as never,
        req: { context: {} } as never,
        survivorId: 's',
      }),
    ).rejects.toMatchObject({
      message: expect.stringContaining('donations'),
      name: 'MergeAbortedError',
    })

    expect(store.users.some((doc) => doc.id === 'l')).toBe(true)
  })

  it('MergeAbortedError is the exported error class instances actually are', async () => {
    mockedUserRecordFields.mockReturnValue([
      { collection: 'donations', field: 'donor' },
    ])

    const store: Store = {
      users: [
        makeUser({ id: 's', email: 's@x.com' }),
        makeUser({ id: 'l', email: 'l@x.com' }),
      ],
    }

    const payload = createFakePayload(store)
    payload.update.mockImplementation(async (args: { collection: string }) => {
      if (args.collection === 'donations') throw new Error('boom')
      return { docs: [], errors: [] }
    })

    let caught: unknown
    try {
      await mergeUsers({
        loserId: 'l',
        payload: payload as never,
        req: { context: {} } as never,
        survivorId: 's',
      })
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(MergeAbortedError)
  })
})
