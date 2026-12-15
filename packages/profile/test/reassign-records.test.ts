import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest'

import { getHeldRecordFields } from '../src/account/records-registry'
import { reassignRecordsEndpoint } from '../src/users/endpoints/reassign-records'
import { getAnswer } from './answer'
import { payloadWith, testPermissions, type TestUser } from './options'

/** Payload as the plugin leaves it, the site's permissions read off the person asked about. */
const basePayload = payloadWith({ access: testPermissions })

// The staff tool that moves every record a closed or regretted profile owns
// onto a live one, one registry field at a time. `getHeldRecordFields` is
// mocked: it reads the Payload config, which is not this file's to exercise.
// What is: who is refused, how each field moves, what is logged, and that a
// failure partway stops the loop rather than continuing past it.

// The scan is the test's; the repoint is the module's own.
vi.mock('../src/account/records-registry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/account/records-registry')>()),
  getHeldRecordFields: vi.fn(),
}))

const mockedHeldRecordFields = getHeldRecordFields as unknown as Mock

type MockUser = TestUser & { id: string }

const makeReq = ({
  body,
  fromId = 'from-1',
  updateImpl,
  user,
}: {
  body?: Record<string, unknown>
  fromId?: string
  /** Override `update`'s default per-call behavior, for the mid-loop-failure test. */
  updateImpl?: (args: {
    collection: string
    where: { [key: string]: { equals: string } }
  }) => Promise<{ docs: unknown[]; errors: never[] }>
  user: MockUser | null
}) => {
  const findByID = vi.fn(
    async (args: { collection: string; id: string; trash?: boolean }) => {
      const { collection, id } = args
      if (collection !== 'users')
        throw new Error(`unexpected collection ${collection}`)
      if (id === fromId)
        return { id: fromId, deletedAt: new Date().toISOString() }
      return { id, deletedAt: null }
    },
  )

  const update = vi.fn(
    updateImpl ?? (async () => ({ docs: [{ id: 'doc-1' }], errors: [] })),
  )

  const create = vi.fn().mockResolvedValue({})

  const payload = {
    ...basePayload,
    // No transaction here: the database's is the integration suite's.
    db: {},
    findByID,
    update,
    create,
    logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
  }

  const req = {
    payload,
    routeParams: { id: fromId },
    user,
    data: body ?? {},
  }

  return { req: req as never, payload, findByID, update, create }
}

const call = (req: unknown) =>
  getAnswer(reassignRecordsEndpoint.handler(req as never))

const getResponseJson = async (response: Response) =>
  (await response.json()) as Record<string, unknown>

beforeEach(() => {
  mockedHeldRecordFields.mockReturnValue([
    { collection: 'donations', field: 'donor' },
    { collection: 'reservations', field: 'customer' },
  ])
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('reassignRecordsEndpoint: refusals', () => {
  it('⚠️ refuses a non-admin caller, and touches nothing', async () => {
    const { req, findByID, update } = makeReq({
      user: { id: 'staff-1', may: [] },
      body: { toUserId: 'to-1', reason: 'testing' },
    })

    const response = await call(req)
    expect(response.status).toBe(403)
    expect(findByID).not.toHaveBeenCalled()
    expect(update).not.toHaveBeenCalled()
  })

  it('refuses an anonymous caller the same way', async () => {
    const { req } = makeReq({
      user: null,
      body: { toUserId: 'to-1', reason: 'testing' },
    })

    expect((await call(req)).status).toBe(403)
  })

  it('refuses a missing toUserId', async () => {
    const { req } = makeReq({
      user: { id: 'admin-1', may: 'all' },
      body: { reason: 'testing' },
    })

    expect((await call(req)).status).toBe(400)
  })

  it('refuses reassigning a profile to itself', async () => {
    const { req } = makeReq({
      fromId: 'same-1',
      user: { id: 'admin-1', may: 'all' },
      body: { toUserId: 'same-1', reason: 'testing' },
    })

    expect((await call(req)).status).toBe(400)
  })

  it('⚠️ refuses a missing reason: this action must always be logged with one', async () => {
    const { req, update } = makeReq({
      user: { id: 'admin-1', may: 'all' },
      body: { toUserId: 'to-1' },
    })

    expect((await call(req)).status).toBe(400)
    expect(update).not.toHaveBeenCalled()
  })
})

describe('reassignRecordsEndpoint: a successful reassignment', () => {
  it('looks up the SOURCE with trash:true and the DESTINATION without it', async () => {
    const { req, findByID } = makeReq({
      user: { id: 'admin-1', may: 'all' },
      body: { toUserId: 'to-1', reason: 'duplicate profile' },
    })

    await call(req)

    const sourceCall = findByID.mock.calls.find((c) => c[0].id === 'from-1')![0]
    const destCall = findByID.mock.calls.find((c) => c[0].id === 'to-1')![0]

    expect(
      sourceCall.trash,
      '⚠️ the source is expected to often be a CLOSED profile: this is the whole "regret" scenario',
    ).toBe(true)
    expect(
      destCall.trash,
      '⚠️ the destination must be a LIVE profile: no trash reach here, or this recreates the same lockout',
    ).toBeUndefined()
  })

  it('reassigns every registry field, one bulk update per collection', async () => {
    const { req, update } = makeReq({
      user: { id: 'admin-1', may: 'all' },
      body: { toUserId: 'to-1', reason: 'duplicate profile' },
    })

    const response = await call(req)
    expect(response.status).toBe(200)

    expect(update).toHaveBeenCalledTimes(2)
    expect(update.mock.calls[0]![0]).toMatchObject({
      collection: 'donations',
      data: { donor: 'to-1' },
      where: { donor: { equals: 'from-1' } },
    })
    expect(update.mock.calls[1]![0]).toMatchObject({
      collection: 'reservations',
      data: { customer: 'to-1' },
      where: { customer: { equals: 'from-1' } },
    })

    const body = await getResponseJson(response)
    expect(body.ok).toBe(true)
  })

  it('omits a collection from the summary when nothing was found to move', async () => {
    const { req } = makeReq({
      user: { id: 'admin-1', may: 'all' },
      body: { toUserId: 'to-1', reason: 'duplicate profile' },
      updateImpl: async ({ collection }) => ({
        docs: collection === 'donations' ? [{ id: 'd1' }, { id: 'd2' }] : [],
        errors: [],
      }),
    })

    const response = await call(req)
    const body = await getResponseJson(response)

    expect(body.reassigned).toEqual([
      { collection: 'donations', count: 2, field: 'donor' },
    ])
  })

  it('honors an explicit `collections` filter rather than reassigning the whole registry', async () => {
    const { req, update } = makeReq({
      user: { id: 'admin-1', may: 'all' },
      body: {
        toUserId: 'to-1',
        reason: 'duplicate profile',
        collections: ['donations'],
      },
    })

    await call(req)

    expect(update).toHaveBeenCalledTimes(1)
    expect(update.mock.calls[0]![0].collection).toBe('donations')
  })

  it('writes a journal entry on BOTH profiles, with the reason', async () => {
    const { req, create } = makeReq({
      user: { id: 'admin-1', may: 'all' },
      body: {
        toUserId: 'to-1',
        reason: 'duplicate profile, per support ticket #42',
      },
    })

    await call(req)

    expect(create).toHaveBeenCalledTimes(2)

    const fromEntry = create.mock.calls[0]![0]
    const toEntry = create.mock.calls[1]![0]

    expect(fromEntry.data.user).toBe('from-1')
    expect(fromEntry.data.detail).toContain(
      'duplicate profile, per support ticket #42',
    )
    expect(fromEntry.data.detail).toMatch(/^Reassigned/)

    expect(toEntry.data.user).toBe('to-1')
    expect(toEntry.data.detail).toMatch(/^Received/)
    expect(toEntry.data.detail).toContain(
      'duplicate profile, per support ticket #42',
    )
  })
})

describe('reassignRecordsEndpoint: a failure partway through', () => {
  it('⚠️ STOPS at the first failing collection rather than continuing past it, and writes NO journal entries', async () => {
    const { req, update, create } = makeReq({
      user: { id: 'admin-1', may: 'all' },
      body: { toUserId: 'to-1', reason: 'duplicate profile' },
      updateImpl: async ({ collection }) => {
        if (collection === 'donations')
          return { docs: [{ id: 'd1' }], errors: [] }
        throw new Error('simulated failure reassigning reservations')
      },
    })

    const response = await call(req)
    expect(response.status).toBe(500)

    const body = (await getResponseJson(response)) as {
      errors: { data: { step: string }; message: string }[]
    }
    expect(
      body.errors[0]!.message,
      'the response must name WHICH step failed, mirroring eraseEndpoint.ts',
    ).toContain('reassigning reservations')
    expect(body.errors[0]!.data.step).toBe('reassigning reservations.customer')

    // The first collection's update ran inside the transaction, which the
    // failure rolls back; no journal entry is written for either.
    expect(update).toHaveBeenCalledTimes(2)
    expect(create).not.toHaveBeenCalled()
  })
})
