import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  APIError,
  commitTransaction,
  createPayloadRequest,
  getPayload,
  initTransaction,
  type Payload,
} from 'payload'

import { EXAMPLE_BANK } from '../../dev/bank'
import config, { BOOKS_DOMAIN, STAFF_DOMAIN } from '../../dev/payload.config'
import {
  allocateIncomingPayment,
  getAllocationTargets,
  importBankCsv,
  getPaymentOptions,
  registerAllocationTargets,
  suggestAllocations,
  voidIncomingPayment,
  type AllocationTarget,
  type IncomingPaymentRow,
} from '../../src'
import { importBankCsvCommand } from '../../src/cli/import-bank-csv'
import { setIncomingPaymentAside } from '../../src/inbox/inbox'

/**
 * The payments inbox in a site that is not Pravaha, with a
 * stand-in for a module's allocation target: what is recorded once, what is offered,
 * what a person's confirmation writes and remembers, and who may.
 */

const HEADER = 'Direction,Posted,Description,Amount,Type,Balance,Slip'
const row = (date: string, name: string, reference: string, amount: string) =>
  `CREDIT,${date},"Zelle payment from ${name} ${reference}",${amount},P2P_CREDIT,100.00,,`

let payload: Payload
let admin: { id: string }
let member: { id: string }
const written: { amount: number; member?: number | string }[] = []

/** A target that records a note of the money for a known member, as a module's would a donation. */
const notes: AllocationTarget = {
  key: 'test.notes',
  label: 'Notes',
  allowed: () => true,
  allocate: async ({ part }) => {
    written.push({ amount: part.amount, member: part.member })
    return { collection: 'notes', doc: `note-${written.length}` }
  },
  suggest: async ({ member: known, payment }) =>
    known
      ? [
          {
            amount: payment.amount,
            kind: 'create',
            label: 'A note',
            member: known,
            target: 'test.notes',
            why: 'member',
          },
        ]
      : [],
}
const closed: AllocationTarget = {
  ...notes,
  allowed: () => false,
  key: 'test.closed',
  label: 'Closed books',
  suggest: async () => [],
}

const reqAs = (user: unknown) =>
  createPayloadRequest({ user: user as never, payload })

const find = async (where: Record<string, unknown>) =>
  (
    await payload.find({
      collection: 'incoming-payments',
      depth: 0,
      limit: 50,
      where: where as never,
      overrideAccess: true,
    })
  ).docs as unknown as (IncomingPaymentRow & { status: string })[]

const importRows = async (...rows: string[]) =>
  importBankCsv({
    csv: [HEADER, ...rows].join('\n'),
    payload,
    profile: EXAMPLE_BANK,
    req: await reqAs(admin),
  })

beforeAll(async () => {
  payload = await getPayload({ config })
  registerAllocationTargets(payload.config as never, [notes, closed])
  await payload.delete({
    collection: 'users',
    where: { email: { like: 'inbox-' } },
    overrideAccess: true,
  })
  admin = (await payload.create({
    collection: 'users',
    data: {
      email: `inbox-admin${STAFF_DOMAIN}`,
      password: 'inbox-password-1',
    },
    overrideAccess: true,
  })) as { id: string }
  member = (await payload.create({
    collection: 'users',
    data: { email: 'inbox-member@example.org', password: 'inbox-password-1' },
    overrideAccess: true,
  })) as { id: string }
})

beforeEach(async () => {
  written.length = 0
  await payload.delete({
    collection: 'incoming-payments',
    where: { id: { exists: true } },
    overrideAccess: true,
  })
  await payload.delete({
    collection: 'payer-pairings',
    where: { id: { exists: true } },
    overrideAccess: true,
  })
})

afterAll(async () => {
  await payload.db.destroy?.()
})

describe('reading a bank export', () => {
  it('records each payment once, however often the export is read', async () => {
    const rows = [
      row('09/10/2026', 'Maria Sample', '30761847296', '108.00'),
      row('09/11/2026', 'RAVI EXAMPLE', '30761847297', '75.00'),
    ]
    const first = await importRows(...rows)
    expect(first).toMatchObject({ duplicates: 0, unrecognized: 0 })
    expect(first.created).toHaveLength(2)

    // A later download holds the same two and one more.
    const second = await importRows(
      ...rows,
      row('09/12/2026', 'Maria Sample', '30761847298', '20.00'),
    )
    expect(second.created).toHaveLength(1)
    expect(second.duplicates).toBe(2)

    const stored = await find({ source: { equals: 'bank:example-bank' } })
    expect(stored).toHaveLength(3)
    expect(stored.every((payment) => payment.status === 'unmatched')).toBe(true)
    expect(
      stored.find((payment) => payment.reference === '30761847296'),
    ).toMatchObject({
      amount: 10800,
      currency: 'usd',
      method: 'zelle',
      payer: { identity: 'zelle:maria sample', name: 'Maria Sample' },
    })
  })
})

describe('a bank export with a quote that never closes', () => {
  const OPEN_EXPORT = [
    HEADER,
    row('09/10/2026', 'Maria Sample', '30761847296', '108.00'),
    'CREDIT,09/11/2026,"Zelle payment from RAVI EXAMPLE 30761847297,75.00,P2P_CREDIT,100.00,,',
    // No quote after the open one closes it.
    'CREDIT,09/12/2026,Zelle payment from Maria Sample 30761847298,20.00,P2P_CREDIT,120.00,,',
  ].join('\n')

  it('is answered 400 with the line to fix, and records nothing', async () => {
    const endpoints = payload.collections['incoming-payments']!.config.endpoints
    const importEndpoint = (endpoints || []).find(
      (endpoint) => endpoint.path === '/import',
    )!
    const req = await reqAs(
      await payload.findByID({
        collection: 'users',
        id: admin.id,
        overrideAccess: true,
      }),
    )
    req.data = { csv: OPEN_EXPORT, profile: 'example-bank' }
    const refused = await Promise.resolve(importEndpoint.handler(req)).catch(
      (error: unknown) => error,
    )
    expect(refused).toBeInstanceOf(APIError)
    expect(refused).toMatchObject({
      message: expect.stringMatching(/^Line 3 of the export /),
      status: 400,
    })
    expect(await find({})).toHaveLength(0)
  })

  it('is refused by the import command with the same sentence and a failing exit code', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'payment-inbox-')), 'a.csv')
    writeFileSync(file, OPEN_EXPORT)
    const logged = vi
      .spyOn(payload.logger, 'error')
      .mockImplementation(() => {})
    try {
      const exitCode = await importBankCsvCommand.handler({
        args: { file, profile: 'example-bank' },
        getPayload: async () => payload,
      } as never)
      expect(exitCode).toBe(1)
      expect(logged).toHaveBeenCalledWith(
        expect.stringMatching(/^Line 3 of the export /),
      )
    } finally {
      logged.mockRestore()
    }
    expect(await find({})).toHaveLength(0)
  })
})

describe('allocating', () => {
  it('writes through the target, remembers the payer, and offers the next one by itself', async () => {
    const { created } = await importRows(
      row('09/10/2026', 'Maria Sample', '30761847296', '108.00'),
    )
    const id = created[0]!
    const allocated = await allocateIncomingPayment({
      id,
      member: member.id,
      parts: [
        { amount: 10000, kind: 'create', target: 'test.notes' },
        { amount: 800, kind: 'create', target: 'test.notes' },
      ],
      payload,
      remember: true,
      req: await reqAs(admin),
    })
    expect(allocated).toMatchObject({ status: 'allocated' })
    expect(allocated.allocations).toHaveLength(2)
    expect(allocated.allocations?.[0]).toMatchObject({
      amount: 10000,
      collection: 'notes',
      doc: 'note-1',
      kind: 'create',
      target: 'test.notes',
    })
    expect(written).toEqual([
      { amount: 10000, member: member.id },
      { amount: 800, member: member.id },
    ])

    // The same payer, spelled the bank's other way, a week later.
    const next = await importRows(
      row('09/17/2026', 'MARIA  SAMPLE', '30761847299', '50.00'),
    )
    const [suggested] = await find({ id: { equals: next.created[0] } })
    expect(suggested!.status).toBe('suggested')
    const offer = await suggestAllocations({
      payload,
      payment: suggested!,
      req: await reqAs(admin),
    })
    expect(offer).toMatchObject({ member: member.id, via: 'pairing' })
    expect(offer.candidates).toHaveLength(1)
    // Offered, never done: nothing was written for it.
    expect(written).toHaveLength(2)
  })

  it('takes the whole payment or nothing, once', async () => {
    const { created } = await importRows(
      row('09/10/2026', 'Maria Sample', '30761847296', '108.00'),
    )
    const allocate = async (amounts: number[], target = 'test.notes') =>
      allocateIncomingPayment({
        id: created[0]!,
        member: member.id,
        parts: amounts.map((amount) => ({ amount, kind: 'create', target })),
        payload,
        req: await reqAs(admin),
      })

    await expect(allocate([10000])).rejects.toThrow(/add up to the whole/)
    await expect(allocate([10800, 1])).rejects.toThrow(/add up to the whole/)
    await expect(allocate([])).rejects.toThrow(/what the payment was for/)
    // A target the person may not write to refuses the whole allocation.
    await expect(allocate([10800], 'test.closed')).rejects.toThrow(
      /may not allocate/,
    )
    expect(written).toHaveLength(0)
    expect((await find({ id: { equals: created[0] } }))[0]!.status).toBe(
      'unmatched',
    )

    await allocate([10800])
    await expect(allocate([10800])).rejects.toThrow(/already been allocated/)
    expect(written).toHaveLength(1)
    // Not asked to remember: nothing is paired.
    const pairings = await payload.count({
      collection: 'payer-pairings',
      overrideAccess: true,
    })
    expect(pairings.totalDocs).toBe(0)
  })

  it('never pairs an intermediary with a member', async () => {
    await payload.create({
      collection: 'payer-pairings',
      data: {
        identity: 'zelle:example giving fund',
        intermediary: true,
        label: 'EXAMPLE GIVING FUND',
      },
      overrideAccess: true,
    })
    const { created } = await importRows(
      row('09/10/2026', 'EXAMPLE GIVING FUND', '30761847296', '500.00'),
    )
    const [payment] = await find({ id: { equals: created[0] } })
    // A sponsor pays for many donors, so its payments wait for a person.
    expect(payment!.status).toBe('unmatched')
    expect(
      await suggestAllocations({
        payload,
        payment: payment!,
        req: await reqAs(admin),
      }),
    ).toMatchObject({ candidates: [], intermediary: true, member: null })

    await expect(
      allocateIncomingPayment({
        id: created[0]!,
        member: member.id,
        parts: [{ amount: 50000, kind: 'create', target: 'test.notes' }],
        payload,
        remember: true,
        req: await reqAs(admin),
      }),
    ).rejects.toThrow(/intermediary/)
    expect((await find({ id: { equals: created[0] } }))[0]!.status).toBe(
      'unmatched',
    )

    // A person may still say whose donation it was, this once.
    await allocateIncomingPayment({
      id: created[0]!,
      member: member.id,
      parts: [{ amount: 50000, kind: 'create', target: 'test.notes' }],
      payload,
      req: await reqAs(admin),
    })
    expect((await find({ id: { equals: created[0] } }))[0]!.status).toBe(
      'allocated',
    )
  })

  it('refuses a pairing that names both a member and an intermediary, or neither', async () => {
    await expect(
      payload.create({
        collection: 'payer-pairings',
        data: {
          identity: 'zelle:both',
          intermediary: true,
          label: 'Both',
          member: member.id,
        },
        overrideAccess: true,
      }),
    ).rejects.toThrow()
    await expect(
      payload.create({
        collection: 'payer-pairings',
        data: { identity: 'zelle:neither', label: 'Neither' },
        overrideAccess: true,
      }),
    ).rejects.toThrow()
  })

  it('sets a payment aside with a reason and takes it up again', async () => {
    const { created } = await importRows(
      row('09/10/2026', 'Maria Sample', '30761847296', '108.00'),
    )
    const req = await reqAs(admin)
    await expect(
      setIncomingPaymentAside({ id: created[0]!, payload, reason: ' ', req }),
    ).rejects.toThrow(/why/)
    const aside = await setIncomingPaymentAside({
      id: created[0]!,
      payload,
      reason: 'Moved from the savings account',
      req,
    })
    expect(aside).toMatchObject({
      ignoredReason: 'Moved from the savings account',
      status: 'ignored',
    })
    await expect(
      allocateIncomingPayment({
        id: created[0]!,
        parts: [{ amount: 10800, kind: 'create', target: 'test.notes' }],
        payload,
        req,
      }),
    ).rejects.toThrow(/set aside/)
    expect(
      await setIncomingPaymentAside({
        id: created[0]!,
        payload,
        reason: null,
        req,
      }),
    ).toMatchObject({ ignoredReason: null, status: 'unmatched' })
  })
  describe('while an allocation of the same line is not yet committed', () => {
    /** Allocates the line in a transaction left open, and runs `meanwhile` beside it. */
    const besideAllocation = async <T>(
      id: number | string,
      meanwhile: () => Promise<T>,
    ): Promise<PromiseSettledResult<T>> => {
      const allocating = await reqAs(admin)
      await initTransaction(allocating)
      await allocateIncomingPayment({
        id,
        parts: [{ amount: 10800, kind: 'create', target: 'test.notes' }],
        payload,
        req: allocating,
      })
      const other = meanwhile()
      await new Promise((resolve) => setTimeout(resolve, 300))
      await commitTransaction(allocating)
      const [settled] = await Promise.allSettled([other])
      return settled!
    }

    it('refuses to set it aside once the allocation stands', async () => {
      const { created } = await importRows(
        row('09/10/2026', 'Maria Sample', '30761847296', '108.00'),
      )
      const req = await reqAs(admin)
      const settled = await besideAllocation(created[0]!, () =>
        setIncomingPaymentAside({
          id: created[0]!,
          payload,
          reason: 'Moved from the savings account',
          req,
        }),
      )
      expect(settled.status).toBe('rejected')
      const [line] = await find({ id: { equals: created[0] } })
      expect(line!.status).toBe('allocated')
    })

    it('reads a void of it as a void of an allocated payment', async () => {
      const { created } = await importRows(
        row('09/10/2026', 'Maria Sample', '30761847296', '108.00'),
      )
      const [line] = (await find({
        id: { equals: created[0] },
      })) as unknown as {
        id: string
        source: string
        sourceKey: string
      }[]
      const req = await reqAs(admin)
      const settled = await besideAllocation(line!.id, () =>
        voidIncomingPayment({
          key: line!.sourceKey,
          payload,
          req,
          source: line!.source,
        }),
      )
      expect(settled).toEqual({ status: 'fulfilled', value: 'raised' })
    })
  })
})

describe('who may', () => {
  it('lets only those who work the inbox import, and only a profile the app named', async () => {
    const endpoints = payload.collections['incoming-payments']!.config.endpoints
    const importEndpoint = (endpoints || []).find(
      (endpoint) => endpoint.path === '/import',
    )!
    const post = async (user: unknown, body: unknown) => {
      const req = await reqAs(user)
      req.data = body as never
      try {
        const response = await importEndpoint.handler(req)
        return { body: await response.json(), status: response.status }
      } catch (error) {
        return { body: null, status: (error as { status?: number }).status }
      }
    }
    const csv = [
      HEADER,
      row('09/10/2026', 'Maria Sample', '30761847296', '108.00'),
    ].join('\n')
    const adminUser = await payload.findByID({
      collection: 'users',
      id: admin.id,
      overrideAccess: true,
    })
    const memberUser = await payload.findByID({
      collection: 'users',
      id: member.id,
      overrideAccess: true,
    })

    expect((await post(null, { csv, profile: 'example-bank' })).status).toBe(
      401,
    )
    expect(
      (await post(memberUser, { csv, profile: 'example-bank' })).status,
    ).toBe(403)
    expect(
      (await post(adminUser, { csv, profile: 'another-bank' })).status,
    ).toBe(400)
    expect((await post(adminUser, { profile: 'example-bank' })).status).toBe(
      400,
    )
    const imported = await post(adminUser, { csv, profile: 'example-bank' })
    expect(imported.status).toBe(200)
    expect(imported.body).toMatchObject({ duplicates: 0, unrecognized: 0 })
    expect(imported.body.created).toHaveLength(1)
  })

  it('answers with the payment as whoever works the inbox may read it, naming no account', async () => {
    // The import's author is the staff member who brought the file in; a
    // read past access at depth 1 would hand their whole account to
    // whoever allocates the row.
    const bookkeeper = (await payload.create({
      collection: 'users',
      data: {
        email: `answer-books-${Date.now()}${BOOKS_DOMAIN}`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })) as { id: string }
    const { created } = await importRows(
      row('09/11/2026', 'Ann Answer', '30761847301', '20.00'),
    )
    const id = String(created[0]!)
    const endpoints =
      payload.collections['incoming-payments']!.config.endpoints || []
    const post = async (path: string, body: unknown) => {
      const endpoint = endpoints.find((candidate) => candidate.path === path)!
      const req = await reqAs(bookkeeper)
      req.data = body as never
      req.routeParams = { id }
      const response = await endpoint.handler(req)
      return { body: await response.json(), status: response.status }
    }
    // An account read past access would carry its address.
    const namesNoAccount = (body: unknown) => {
      const text = JSON.stringify(body)
      for (const domain of [STAFF_DOMAIN, BOOKS_DOMAIN]) {
        expect(
          text,
          `the answer carries an account at ${domain}`,
        ).not.toContain(domain)
      }
    }

    const aside = await post('/:id/set-aside', {
      reason: 'Between our own accounts',
    })
    expect(aside.status).toBe(200)
    expect(aside.body.status).toBe('ignored')
    namesNoAccount(aside.body)
    const reopened = await post('/:id/reopen', {})
    expect(reopened.status).toBe(200)
    namesNoAccount(reopened.body)
    const allocated = await post('/:id/allocate', {
      member: member.id,
      parts: [{ amount: 2000, kind: 'create', target: 'test.notes' }],
    })
    expect(allocated.status).toBe(200)
    namesNoAccount(allocated.body)
    expect(allocated.body.allocatedBy).toBe(bookkeeper.id)
    expect(allocated.body.createdBy).toMatchObject({ value: admin.id })
  })

  it('offers what a chosen member could be, from the targets the caller may allocate to', async () => {
    const bookkeeper = (await payload.create({
      collection: 'users',
      data: {
        email: `chosen-books-${Date.now()}${BOOKS_DOMAIN}`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })) as { id: string }
    // A target only the superuser may allocate to, offering every payment.
    const kept: AllocationTarget = {
      ...notes,
      allowed: ({ user }) => String(user?.id) === admin.id,
      key: 'test.kept',
      label: 'Kept books',
      suggest: async ({ payment }) => [
        {
          amount: payment.amount,
          kind: 'create',
          label: 'Kept books',
          target: 'test.kept',
          why: 'amount',
        },
      ],
    }
    const targets = getAllocationTargets(payload) as AllocationTarget[]
    targets.push(kept)
    try {
      const { created } = await importRows(
        row('09/12/2026', 'Nobody Known', '30761847302', '15.00'),
      )
      const id = String(created[0]!)
      const endpoint = (
        payload.collections['incoming-payments']!.config.endpoints || []
      ).find((candidate) => candidate.path === '/:id/suggestions')!
      const ask = async (user: unknown, query: Record<string, string> = {}) => {
        const req = await reqAs(user)
        req.routeParams = { id }
        req.query = query
        try {
          const response = await endpoint.handler(req)
          return { body: await response.json(), status: response.status }
        } catch (error) {
          return { body: null, status: (error as { status?: number }).status }
        }
      }
      const asAdmin = await payload.findByID({
        collection: 'users',
        id: admin.id,
        overrideAccess: true,
      })

      // Nobody knows the payer: the bookkeeper is offered nothing, and is
      // never shown what a target keeps from them.
      expect((await ask(bookkeeper)).body).toMatchObject({
        candidates: [],
        candidatesFor: null,
        member: null,
      })
      expect(
        (await ask(asAdmin)).body.candidates.map(
          (candidate: { target: string }) => candidate.target,
        ),
      ).toEqual(['test.kept'])

      // A person names the member; the payer as read is still unknown.
      const chosen = await ask(bookkeeper, { member: member.id })
      expect(chosen.status).toBe(200)
      expect(chosen.body).toMatchObject({
        candidates: [{ member: member.id, target: 'test.notes' }],
        candidatesFor: member.id,
        member: null,
      })
      expect(chosen.body.candidates).toHaveLength(1)
      expect(
        (
          await ask(bookkeeper, {
            member: '01a00000-0000-7000-8000-000000000000',
          })
        ).status,
      ).toBe(404)
    } finally {
      targets.splice(targets.indexOf(kept), 1)
    }
  })

  it('shows the inbox and its pairings to those who work it and to no one else', async () => {
    await importRows(row('09/10/2026', 'Maria Sample', '30761847296', '108.00'))
    const as = async (
      user: unknown,
      collection: 'incoming-payments' | 'payer-pairings',
    ) =>
      payload.find({
        collection,
        overrideAccess: false,
        user: user as never,
      })
    const adminUser = await payload.findByID({
      collection: 'users',
      id: admin.id,
      overrideAccess: true,
    })
    const memberUser = await payload.findByID({
      collection: 'users',
      id: member.id,
      overrideAccess: true,
    })
    expect((await as(adminUser, 'incoming-payments')).totalDocs).toBe(1)
    // A bookkeeper works the inbox and decides nothing else.
    const bookkeeper = await payload.create({
      collection: 'users',
      data: {
        email: `books-${Date.now()}${BOOKS_DOMAIN}`,
        password: 'int-test-password-1',
      } as never,
      overrideAccess: true,
    })
    expect((await as(bookkeeper, 'incoming-payments')).totalDocs).toBe(1)
    await as(bookkeeper, 'payer-pairings')
    await expect(as(memberUser, 'incoming-payments')).rejects.toThrow()
    await expect(as(memberUser, 'payer-pairings')).rejects.toThrow()
    await expect(as(null, 'incoming-payments')).rejects.toThrow()
    // A row is written by a source, never typed in.
    await expect(
      payload.create({
        collection: 'incoming-payments',
        data: {
          amount: 1,
          currency: 'usd',
          method: 'cash',
          receivedAt: new Date().toISOString(),
          source: 'typed',
          sourceKey: 'typed-1',
        } as never,
        overrideAccess: false,
        user: adminUser as never,
      }),
    ).rejects.toThrow()
  })
  it('changes a line only through its own endpoints: never an update or a delete through the API', async () => {
    await importRows(row('09/10/2026', 'Maria Sample', '30761847296', '108.00'))
    const [line] = await find({})
    const adminUser = await payload.findByID({
      collection: 'users',
      id: admin.id,
      overrideAccess: true,
    })
    await expect(
      payload.update({
        collection: 'incoming-payments',
        data: { status: 'suggested' } as never,
        id: line!.id,
        overrideAccess: false,
        user: adminUser as never,
      }),
    ).rejects.toThrow()
    await expect(
      payload.delete({
        collection: 'incoming-payments',
        id: line!.id,
        overrideAccess: false,
        user: adminUser as never,
      }),
    ).rejects.toThrow()
    expect(await find({ id: { equals: line!.id } })).toHaveLength(1)
  })
})

/** An account with a Stripe customer and a pairing of its name, as a site holds a paying member. */
const memberWithCustomer = async (name: string) => {
  const created = (await payload.create({
    collection: 'users',
    data: { email: `inbox-${name}@example.org`, password: 'inbox-password-1' },
    overrideAccess: true,
  })) as { id: string }
  await payload.db.updateOne({
    collection: 'users',
    data: { stripeCustomerId: `cus_${name}` },
    id: created.id,
  })
  await payload.create({
    collection: 'payer-pairings',
    data: {
      identity: `zelle:${name}`,
      label: name.toUpperCase(),
      member: created.id,
      method: 'zelle',
    },
    overrideAccess: true,
  })
  return created
}

/** Stubs the Stripe client for `run`, returning the stub of `customers.del`. */
const withStripeStub = async (run: () => Promise<unknown>) => {
  const del = vi.fn(async () => ({ deleted: true }))
  const client = vi
    .spyOn(getPaymentOptions(payload).processors[0]!, 'client')
    .mockReturnValue({ customers: { del } } as never)
  try {
    await run()
  } finally {
    client.mockRestore()
  }
  return del
}

/**
 * Adds a hook to the accounts after the plugin's own for `run`, as a plugin
 * listed later adds its guard: donation's refusal while a monthly donation
 * runs.
 */
const withLaterHook = async (
  kind: 'beforeChange' | 'beforeDelete',
  hook: (args: never) => unknown,
  run: () => Promise<unknown>,
) => {
  const hooks = payload.collections.users.config.hooks[kind] as unknown[]
  hooks.push(hook)
  try {
    await run()
  } finally {
    hooks.splice(hooks.indexOf(hook), 1)
  }
}

/** What is left of the member: their customer id, or undefined once the account is gone, and their pairings. */
const getLeft = async (member: { id: string }) => {
  const account = (await payload.findByID({
    collection: 'users',
    depth: 0,
    disableErrors: true,
    id: member.id,
    overrideAccess: true,
  })) as null | { stripeCustomerId?: null | string }
  const pairings = await payload.count({
    collection: 'payer-pairings',
    overrideAccess: true,
    where: { member: { equals: member.id } },
  })
  return {
    customer: account ? (account.stripeCustomerId ?? null) : undefined,
    pairings: pairings.totalDocs,
  }
}

const refuseDelete = () => {
  throw new APIError('Cancel the recurring donation first.', 409)
}

describe('a member whose delete a later check refuses', () => {
  it('keeps the customer Stripe keeps for them, and their pairings', async () => {
    const kept = await memberWithCustomer('refused-delete')
    const del = await withStripeStub(() =>
      withLaterHook('beforeDelete', refuseDelete, async () => {
        await expect(
          payload.delete({
            collection: 'users',
            id: kept.id,
            overrideAccess: true,
          }),
        ).rejects.toThrow('Cancel the recurring donation first.')
      }),
    )
    expect(del).not.toHaveBeenCalled()
    expect(await getLeft(kept)).toEqual({
      customer: 'cus_refused-delete',
      pairings: 1,
    })
  })

  it('keeps the customer when the delete names the account by a query', async () => {
    const kept = await memberWithCustomer('refused-bulk')
    const del = await withStripeStub(() =>
      withLaterHook('beforeDelete', refuseDelete, async () => {
        await expect(
          payload.delete({
            collection: 'users',
            overrideAccess: true,
            where: { id: { equals: kept.id } },
          }),
        ).rejects.toThrow('Cancel the recurring donation first.')
      }),
    )
    expect(del).not.toHaveBeenCalled()
    expect((await getLeft(kept)).customer).toBe('cus_refused-bulk')
  })

  it('keeps the customers of the accounts it is deleted among, which go together once none is refused', async () => {
    const kept = await memberWithCustomer('refused-among')
    const other = await memberWithCustomer('deleted-among')
    const deleteBoth = () =>
      payload.delete({
        collection: 'users',
        overrideAccess: true,
        where: { id: { in: [kept.id, other.id] } },
      })
    const refuseKept = ({ id }: { id: string }) => {
      if (id === kept.id) refuseDelete()
    }
    const refused = await withStripeStub(() =>
      withLaterHook('beforeDelete', refuseKept, () =>
        deleteBoth().catch(() => undefined),
      ),
    )
    expect(refused).not.toHaveBeenCalled()
    expect(await getLeft(kept)).toEqual({
      customer: 'cus_refused-among',
      pairings: 1,
    })
    expect(await getLeft(other)).toEqual({
      customer: 'cus_deleted-among',
      pairings: 1,
    })

    const deleted = await withStripeStub(deleteBoth)
    expect(deleted).toHaveBeenCalledTimes(2)
    expect(await getLeft(other)).toEqual({ customer: undefined, pairings: 0 })
  })
})

describe('a deleted member, answered with only some fields', () => {
  it('still loses the customer Stripe keeps for them', async () => {
    const gone = await memberWithCustomer('deleted-select')
    const del = await withStripeStub(() =>
      payload.delete({
        collection: 'users',
        id: gone.id,
        overrideAccess: true,
        select: { email: true },
      }),
    )
    expect(del).toHaveBeenCalledWith('cus_deleted-select')
    expect(await getLeft(gone)).toEqual({ customer: undefined, pairings: 0 })
  })
})

describe('a member whose erasure a later check refuses', () => {
  it('keeps the customer Stripe keeps for them, and their pairings', async () => {
    const kept = await memberWithCustomer('refused-erasure')
    const refuseErasure = ({ data }: { data: { erasedAt?: unknown } }) => {
      if (data.erasedAt) throw new APIError('The erasure is refused.', 409)
      return data
    }
    const del = await withStripeStub(() =>
      withLaterHook('beforeChange', refuseErasure, async () => {
        await expect(
          payload.update({
            collection: 'users',
            data: { erasedAt: new Date().toISOString() } as never,
            id: kept.id,
            overrideAccess: true,
          }),
        ).rejects.toThrow('The erasure is refused.')
      }),
    )
    expect(del).not.toHaveBeenCalled()
    expect(await getLeft(kept)).toEqual({
      customer: 'cus_refused-erasure',
      pairings: 1,
    })
  })
})

describe('an erased member', () => {
  it('loses the pairings of their name and the customer Stripe keeps for them', async () => {
    const erasable = (await payload.create({
      collection: 'users',
      data: { email: 'inbox-erased@example.org', password: 'inbox-password-1' },
      overrideAccess: true,
    })) as { id: string }
    await payload.db.updateOne({
      collection: 'users',
      data: { stripeCustomerId: 'cus_erased' },
      id: erasable.id,
    })
    await payload.create({
      collection: 'payer-pairings',
      data: {
        identity: 'zelle:erased member',
        label: 'ERASED MEMBER',
        member: erasable.id,
        method: 'zelle',
      },
      overrideAccess: true,
    })
    const del = vi.fn(async () => ({ deleted: true }))
    const client = vi
      .spyOn(getPaymentOptions(payload).processors[0]!, 'client')
      .mockReturnValue({ customers: { del } } as never)
    try {
      await payload.update({
        collection: 'users',
        data: { erasedAt: new Date().toISOString() } as never,
        id: erasable.id,
        overrideAccess: true,
      })
    } finally {
      client.mockRestore()
    }
    expect(del).toHaveBeenCalledWith('cus_erased')
    const after = (await payload.findByID({
      collection: 'users',
      depth: 0,
      id: erasable.id,
      overrideAccess: true,
    })) as { stripeCustomerId?: null | string }
    expect(after.stripeCustomerId ?? null).toBeNull()
    const pairings = await payload.count({
      collection: 'payer-pairings',
      overrideAccess: true,
      where: { member: { equals: erasable.id } },
    })
    expect(pairings.totalDocs).toBe(0)
  })
})

describe('a deleted member', () => {
  it('loses the pairings of their name and the customer Stripe keeps for them, as an erased one does', async () => {
    const deletable = (await payload.create({
      collection: 'users',
      data: {
        email: 'inbox-deleted@example.org',
        password: 'inbox-password-1',
      },
      overrideAccess: true,
    })) as { id: string }
    await payload.db.updateOne({
      collection: 'users',
      data: { stripeCustomerId: 'cus_deleted' },
      id: deletable.id,
    })
    await payload.create({
      collection: 'payer-pairings',
      data: {
        identity: 'zelle:deleted member',
        label: 'DELETED MEMBER',
        member: deletable.id,
        method: 'zelle',
      },
      overrideAccess: true,
    })
    const del = vi.fn(async () => ({ deleted: true }))
    const client = vi
      .spyOn(getPaymentOptions(payload).processors[0]!, 'client')
      .mockReturnValue({ customers: { del } } as never)
    try {
      await payload.delete({
        collection: 'users',
        id: deletable.id,
        overrideAccess: true,
      })
    } finally {
      client.mockRestore()
    }
    expect(del).toHaveBeenCalledWith('cus_deleted')
    const pairings = await payload.count({
      collection: 'payer-pairings',
      overrideAccess: true,
      where: { identity: { equals: 'zelle:deleted member' } },
    })
    expect(pairings.totalDocs).toBe(0)
  })
})

describe('a bank export’s other columns', () => {
  it('are not kept: only the cells the profile names', async () => {
    const { created } = await importRows(
      row('09/12/2026', 'Kept Columns', '30761847299', '12.00'),
    )
    const [payment] = await find({ id: { equals: created[0] } })
    const fields = (payment as unknown as { raw: { fields: object } }).raw
      .fields
    expect(Object.keys(fields).sort()).toEqual(
      Object.keys(EXAMPLE_BANK.columns).sort(),
    )
  })
})
