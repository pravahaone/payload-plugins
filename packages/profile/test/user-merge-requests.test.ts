import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest'

import {
  getConfirmationExpiry,
  createToken,
  hashToken,
} from '@pravahaone/shared/payload'

import { sendMergeConfirmationEmail } from '../src/account/merge-requests'
import { MergeAbortedError, mergeUsers } from '../src/account/merge-users'
import { confirmMergeRequestEndpoint } from '../src/collections/user-merge-requests/confirm-endpoint'
import { executeMergeEndpoint } from '../src/collections/user-merge-requests/execute-endpoint'
import { requestMergeEndpoint } from '../src/users/endpoints/request-merge'
import { getAnswer } from './answer'
import { payloadWith, testPermissions, type TestUser } from './options'

/** Payload as the plugin leaves it, the site's permissions read off the person asked about. */
const basePayload = payloadWith({ access: testPermissions })

// The three endpoints around the account merge, which is irreversible and a
// takeover if ownership is not proven. The token and its expiry (shared's) and
// the mail are fakes, but `merge-requests`' `isMergeRequestDead` stays
// real, as its use in the duplicate and terminal-status checks is what is
// under test. `mergeUsers` is mocked for the execute endpoint only; the
// engine has `merge-users.test.ts`, and this covers the gates around it and
// how the endpoint answers success, `MergeAbortedError` and failure.

vi.mock('../src/account/merge-requests', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../src/account/merge-requests')>()
  return { ...actual, sendMergeConfirmationEmail: vi.fn() }
})

vi.mock('../src/account/merge-users', () => {
  class MergeAbortedError extends Error {
    constructor(message: string) {
      super(message)
      this.name = 'MergeAbortedError'
    }
  }

  return { MergeAbortedError, mergeUsers: vi.fn() }
})

// The tokens are the test's; the transaction is Payload's; what belongs
// here is the endpoint's own behavior inside it.
vi.mock('@pravahaone/shared/payload', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@pravahaone/shared/payload')>()),
  getConfirmationExpiry: vi.fn(),
  createToken: vi.fn(),
  lockRow: async () => undefined,
  withTransaction: (_req: unknown, work: () => Promise<unknown>) => work(),
}))

const mockedIssueMergeToken = createToken as unknown as Mock
const mockedMergeTokenExpiry = getConfirmationExpiry as unknown as Mock
const mockedSendMergeConfirmationEmail =
  sendMergeConfirmationEmail as unknown as Mock
const mockedMergeUsers = mergeUsers as unknown as Mock

type MockUser = TestUser & { id: string }

beforeEach(() => {
  mockedIssueMergeToken.mockReset().mockReturnValue('token')
  mockedMergeTokenExpiry.mockReset().mockReturnValue('2099-01-01T00:00:00.000Z')
  mockedSendMergeConfirmationEmail.mockReset().mockResolvedValue(undefined)
  mockedMergeUsers.mockReset()
})

afterEach(() => {
  vi.clearAllMocks()
})

// ---------------------------------------------------------------------------
// requestMergeEndpoint: POST /api/users/:id/merge-requests
// ---------------------------------------------------------------------------

const survivorDoc = (overrides: Record<string, unknown> = {}) => ({
  id: 'survivor-1',
  email: 'survivor@example.com',
  ...overrides,
})

const loserDoc = (overrides: Record<string, unknown> = {}) => ({
  id: 'loser-1',
  email: 'loser@example.com',
  ...overrides,
})

const makeRequestReq = ({
  body,
  existingRequest,
  findSurvivorImpl,
  loser = loserDoc(),
  survivor = survivorDoc(),
  survivorId = 'survivor-1',
  user,
}: {
  body?: Record<string, unknown>
  existingRequest?: Record<string, unknown> | null
  findSurvivorImpl?: () => Promise<unknown>
  loser?: Record<string, unknown> | null
  survivor?: Record<string, unknown>
  survivorId?: string
  user: MockUser | null
}) => {
  const findByID = vi.fn(findSurvivorImpl ?? (async () => survivor))

  const findOne = vi.fn(async (args: { collection: string }) => {
    if (args.collection === 'users') return loser ?? null
    if (args.collection === 'user-merge-requests') {
      return existingRequest ?? null
    }
    throw new Error(`unexpected collection ${args.collection}`)
  })

  const update = vi.fn().mockResolvedValue({})
  const create = vi.fn().mockResolvedValue({ id: 'merge-req-1' })

  const payload = {
    ...basePayload,
    create,
    findOne,
    findByID,
    logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
    update,
  }

  const req = {
    data: body ?? {},
    payload,
    routeParams: { id: survivorId },
    user,
  }

  return { create, findOne, findByID, payload, req: req as never, update }
}

const callRequest = (req: unknown) =>
  getAnswer(requestMergeEndpoint.handler(req as never))

describe('requestMergeEndpoint: refusals', () => {
  it('refuses a non-staff caller, and touches nothing', async () => {
    const { req, findByID, findOne } = makeRequestReq({
      body: { loserEmail: 'loser@example.com' },
      user: { id: 'member-1', may: [] },
    })

    const response = await callRequest(req)
    expect(response.status).toBe(403)
    expect(findByID).not.toHaveBeenCalled()
    expect(findOne).not.toHaveBeenCalled()
  })

  it('refuses an anonymous caller the same way', async () => {
    const { req } = makeRequestReq({
      body: { loserEmail: 'loser@example.com' },
      user: null,
    })

    expect((await callRequest(req)).status).toBe(403)
  })

  it('refuses when there is no survivor id in the route', async () => {
    const payload = {
      ...basePayload,
      create: vi.fn(),
      findOne: vi.fn(),
      findByID: vi.fn(),
      logger: { error: vi.fn() },
      update: vi.fn(),
    }
    const req = {
      data: { loserEmail: 'loser@example.com' },
      payload,
      routeParams: {},
      user: { id: 'staff-1', may: 'all' },
    }

    expect((await callRequest(req as never)).status).toBe(400)
  })

  it('refuses a missing loserEmail', async () => {
    const { req } = makeRequestReq({
      body: {},
      user: { id: 'staff-1', may: 'all' },
    })

    expect((await callRequest(req)).status).toBe(400)
  })

  it('refuses the survivor’s own email address', async () => {
    const { req } = makeRequestReq({
      body: { loserEmail: 'survivor@example.com' },
      user: { id: 'staff-1', may: 'all' },
    })

    expect((await callRequest(req)).status).toBe(400)
  })

  it('404s when the survivor account cannot be found', async () => {
    const { req } = makeRequestReq({
      body: { loserEmail: 'loser@example.com' },
      // `disableErrors`: no such row is null, not a throw.
      findSurvivorImpl: async () => null,
      user: { id: 'staff-1', may: 'all' },
    })

    expect((await callRequest(req)).status).toBe(404)
  })

  it('404s when no account matches the loser email', async () => {
    const { req } = makeRequestReq({
      body: { loserEmail: 'nobody@example.com' },
      loser: null,
      user: { id: 'staff-1', may: 'all' },
    })

    expect((await callRequest(req)).status).toBe(404)
  })

  it('409s when a live merge request already touches either account', async () => {
    const { create, req } = makeRequestReq({
      body: { loserEmail: 'loser@example.com' },
      existingRequest: {
        id: 'existing-1',
        loserConfirmedAt: null,
        loserTokenExpiresAt: new Date(
          Date.now() + 1000 * 60 * 60,
        ).toISOString(),
        status: 'pending',
        survivorConfirmedAt: null,
        survivorTokenExpiresAt: new Date(
          Date.now() + 1000 * 60 * 60,
        ).toISOString(),
      },
      user: { id: 'staff-1', may: 'all' },
    })

    const response = await callRequest(req)
    expect(response.status).toBe(409)
    expect(await response.json()).toMatchObject({
      errors: [{ data: { existingMergeRequestId: 'existing-1' } }],
    })
    expect(create).not.toHaveBeenCalled()
  })
})

describe('requestMergeEndpoint: the stale-request self-heal', () => {
  it('⚠️ self-heals a dead pending request instead of refusing forever, then starts a fresh one', async () => {
    const dead = {
      id: 'existing-1',
      loserConfirmedAt: null,
      loserTokenExpiresAt: new Date(Date.now() + 1000 * 60 * 60).toISOString(),
      status: 'pending',
      survivorConfirmedAt: null,
      // Never confirmed, and the token already expired: nothing can ever
      // move this row to `confirmed`.
      survivorTokenExpiresAt: new Date(Date.now() - 1000).toISOString(),
    }

    const { create, req, update } = makeRequestReq({
      body: { loserEmail: 'loser@example.com' },
      existingRequest: dead,
      user: { id: 'staff-1', may: 'all' },
    })

    const response = await callRequest(req)

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'user-merge-requests',
        data: { status: 'expired' },
        id: 'existing-1',
      }),
    )
    expect(create).toHaveBeenCalledTimes(1)
    expect(response.status).toBe(200)

    const body = (await response.json()) as Record<string, unknown>
    expect(body.ok).toBe(true)
    expect(body.mergeRequestId).toBe('merge-req-1')
  })
})

describe('requestMergeEndpoint: a successful request', () => {
  it('creates the merge request with tokens, snapshots and the requesting staff member', async () => {
    mockedIssueMergeToken
      .mockReturnValueOnce('survivor-token')
      .mockReturnValueOnce('loser-token')

    const { create, req } = makeRequestReq({
      body: { loserEmail: 'loser@example.com', note: 'reported by donor' },
      user: { id: 'staff-1', may: 'all' },
    })

    await callRequest(req)

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'user-merge-requests',
        data: expect.objectContaining({
          loser: 'loser-1',
          loserEmailSnapshot: 'loser@example.com',
          loserTokenHash: hashToken('loser-token'),
          loserTokenExpiresAt: '2099-01-01T00:00:00.000Z',
          note: 'reported by donor',
          status: 'pending',
          survivor: 'survivor-1',
          survivorEmailSnapshot: 'survivor@example.com',
          survivorTokenHash: hashToken('survivor-token'),
          survivorTokenExpiresAt: '2099-01-01T00:00:00.000Z',
        }),
        // On the staff member's own request, whom Payload stamps as the
        // merge request's author.
        req,
      }),
    )
  })

  it('reports failedSides when a confirmation email fails to send, but still creates the request', async () => {
    mockedSendMergeConfirmationEmail
      .mockResolvedValueOnce(undefined) // survivor side
      .mockRejectedValueOnce(new Error('smtp down')) // loser side

    const { create, req } = makeRequestReq({
      body: { loserEmail: 'loser@example.com' },
      user: { id: 'staff-1', may: 'all' },
    })

    const response = await callRequest(req)
    const body = (await response.json()) as Record<string, unknown>

    expect(body.ok).toBe(true)
    expect(body.failedSides).toEqual(['loser'])
    expect(create).toHaveBeenCalledTimes(1)
  })
})

// ---------------------------------------------------------------------------
// confirmMergeRequestEndpoint: POST /api/user-merge-requests/:id/confirm
// ---------------------------------------------------------------------------

const future = () => new Date(Date.now() + 1000 * 60 * 60).toISOString()
const past = () => new Date(Date.now() - 1000).toISOString()

const pendingMergeRequest = (overrides: Record<string, unknown> = {}) => ({
  id: 'merge-req-1',
  loserConfirmedAt: null,
  loserTokenHash: hashToken('loser-tok'),
  loserTokenExpiresAt: future(),
  status: 'pending',
  survivorConfirmedAt: null,
  survivorTokenHash: hashToken('survivor-tok'),
  survivorTokenExpiresAt: future(),
  ...overrides,
})

const makeConfirmReq = ({
  findImpl,
  id = 'merge-req-1',
  mergeRequest,
  token,
}: {
  findImpl?: () => Promise<unknown>
  id?: string
  mergeRequest?: Record<string, unknown> | null
  token?: unknown
}) => {
  const findByID = vi.fn(
    findImpl ??
      // `disableErrors`: no such row is null, not a throw.
      (async () => mergeRequest ?? null),
  )
  const update = vi.fn().mockResolvedValue({})
  const payload = {
    ...basePayload,
    findByID,
    logger: { error: vi.fn() },
    update,
  }
  const req = {
    data: token === undefined ? {} : { token },
    payload,
    routeParams: { id },
  }

  return { findByID, payload, req: req as never, update }
}

const callConfirm = (req: unknown) =>
  getAnswer(confirmMergeRequestEndpoint.handler(req as never))

describe('confirmMergeRequestEndpoint: refusals', () => {
  it('rejects when there is no id in the route', async () => {
    const payload = { ...basePayload, findByID: vi.fn(), update: vi.fn() }
    const req = {
      data: { token: 'survivor-tok' },
      payload,
      routeParams: {},
    }

    expect((await callConfirm(req as never)).status).toBe(400)
  })

  it('rejects a missing token', async () => {
    const { req } = makeConfirmReq({ mergeRequest: pendingMergeRequest() })

    expect((await callConfirm(req)).status).toBe(400)
  })

  it('rejects when the merge request cannot be found', async () => {
    const { req } = makeConfirmReq({
      mergeRequest: null,
      token: 'survivor-tok',
    })

    expect((await callConfirm(req)).status).toBe(400)
  })

  it.each(['completed', 'cancelled', 'expired'] as const)(
    'rejects a %s request: nothing left to confirm',
    async (status) => {
      const { req, update } = makeConfirmReq({
        mergeRequest: pendingMergeRequest({ status }),
        token: 'survivor-tok',
      })

      expect((await callConfirm(req)).status).toBe(400)
      expect(update).not.toHaveBeenCalled()
    },
  )

  it('rejects a token that matches neither side', async () => {
    const { req, update } = makeConfirmReq({
      mergeRequest: pendingMergeRequest(),
      token: 'garbage',
    })

    expect((await callConfirm(req)).status).toBe(400)
    expect(update).not.toHaveBeenCalled()
  })
})

describe('confirmMergeRequestEndpoint: a dead request', () => {
  it('⚠️ is refused, and left for the daily purge to mark expired', async () => {
    const dead = pendingMergeRequest({
      survivorConfirmedAt: null,
      // Never confirmed, and the token already expired.
      survivorTokenExpiresAt: past(),
    })
    const { req, update } = makeConfirmReq({
      mergeRequest: dead,
      // The other side's token is still valid, but a dead request stays dead
      // whichever link is followed.
      token: 'loser-tok',
    })

    const response = await callConfirm(req)

    expect(response.status).toBe(400)
    expect(update).not.toHaveBeenCalled()
  })
})

describe('confirmMergeRequestEndpoint: a successful confirmation', () => {
  it('confirms the survivor side and leaves status pending until the loser confirms too', async () => {
    const { req, update } = makeConfirmReq({
      mergeRequest: pendingMergeRequest(),
      token: 'survivor-tok',
    })

    const response = await callConfirm(req)
    const body = (await response.json()) as Record<string, unknown>

    expect(body).toEqual({ bothConfirmed: false, ok: true, side: 'survivor' })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'user-merge-requests',
        data: expect.objectContaining({
          loserConfirmedAt: null,
          status: 'pending',
          survivorConfirmedAt: expect.any(String),
        }),
        id: 'merge-req-1',
      }),
    )
  })

  it('flips status to confirmed once both sides have confirmed', async () => {
    const { req, update } = makeConfirmReq({
      mergeRequest: pendingMergeRequest({
        survivorConfirmedAt: new Date().toISOString(),
      }),
      token: 'loser-tok',
    })

    const response = await callConfirm(req)
    const body = (await response.json()) as Record<string, unknown>

    expect(body).toEqual({ bothConfirmed: true, ok: true, side: 'loser' })
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'confirmed' }),
      }),
    )
  })

  it('is idempotent: re-confirming an already-confirmed side does not write again', async () => {
    const { req, update } = makeConfirmReq({
      mergeRequest: pendingMergeRequest({
        survivorConfirmedAt: new Date().toISOString(),
      }),
      token: 'survivor-tok',
    })

    const response = await callConfirm(req)
    const body = (await response.json()) as Record<string, unknown>

    expect(update).not.toHaveBeenCalled()
    expect(body.side).toBe('survivor')
  })
})

// ---------------------------------------------------------------------------
// executeMergeEndpoint: POST /api/user-merge-requests/:id/execute
// ---------------------------------------------------------------------------

const survivorLive = (overrides: Record<string, unknown> = {}) => ({
  id: 'survivor-1',
  email: 'survivor@example.com',
  ...overrides,
})

const loserLive = (overrides: Record<string, unknown> = {}) => ({
  id: 'loser-1',
  email: 'loser@example.com',
  ...overrides,
})

const confirmedMergeRequest = (overrides: Record<string, unknown> = {}) => ({
  id: 'merge-req-1',
  loser: 'loser-1',
  status: 'confirmed',
  survivor: 'survivor-1',
  ...overrides,
})

const makeExecuteReq = ({
  body,
  loser = loserLive(),
  mergeRequest = confirmedMergeRequest(),
  survivor = survivorLive(),
  user,
}: {
  body?: Record<string, unknown>
  loser?: Record<string, unknown>
  mergeRequest?: Record<string, unknown> | null
  survivor?: Record<string, unknown>
  user: MockUser | null
}) => {
  const findByID = vi.fn(async (args: { collection: string; id: string }) => {
    // `disableErrors`: no such row is null, not a throw.
    if (args.collection === 'user-merge-requests') return mergeRequest ?? null
    if (args.collection === 'users') {
      if (args.id === 'survivor-1') return survivor
      if (args.id === 'loser-1') return loser
      throw new Error(`unexpected user id ${args.id}`)
    }
    throw new Error(`unexpected collection ${args.collection}`)
  })

  const update = vi.fn().mockResolvedValue({})
  const create = vi.fn().mockResolvedValue({})

  const payload = {
    ...basePayload,
    create,
    findByID,
    logger: { error: vi.fn() },
    update,
  }

  const req = {
    data: body ?? {},
    payload,
    routeParams: { id: 'merge-req-1' },
    user,
  }

  return { create, findByID, payload, req: req as never, update }
}

const callExecute = (req: unknown) =>
  getAnswer(executeMergeEndpoint.handler(req as never))

const validExecuteBody = {
  confirmLoserEmail: 'loser@example.com',
  confirmSurvivorEmail: 'survivor@example.com',
}

describe('executeMergeEndpoint: refusals', () => {
  it('refuses a non-staff caller, and touches nothing', async () => {
    const { req, findByID } = makeExecuteReq({
      body: validExecuteBody,
      user: { id: 'member-1', may: [] },
    })

    const response = await callExecute(req)
    expect(response.status).toBe(403)
    expect(findByID).not.toHaveBeenCalled()
    expect(mockedMergeUsers).not.toHaveBeenCalled()
  })

  it('refuses when there is no merge request id in the route', async () => {
    const payload = {
      ...basePayload,
      create: vi.fn(),
      findByID: vi.fn(),
      logger: { error: vi.fn() },
      update: vi.fn(),
    }
    const req = {
      data: validExecuteBody,
      payload,
      routeParams: {},
      user: { id: 'staff-1', may: 'all' },
    }

    expect((await callExecute(req as never)).status).toBe(400)
  })

  it('refuses when either confirmation email is missing', async () => {
    const { req } = makeExecuteReq({
      body: { confirmSurvivorEmail: 'survivor@example.com' },
      user: { id: 'staff-1', may: 'all' },
    })

    expect((await callExecute(req)).status).toBe(400)
  })

  it('404s when the merge request cannot be found', async () => {
    const { req } = makeExecuteReq({
      body: validExecuteBody,
      mergeRequest: null,
      user: { id: 'staff-1', may: 'all' },
    })

    expect((await callExecute(req)).status).toBe(404)
  })

  it('refuses to execute a request that is not yet confirmed by both sides', async () => {
    const { req } = makeExecuteReq({
      body: validExecuteBody,
      mergeRequest: confirmedMergeRequest({ status: 'pending' }),
      user: { id: 'staff-1', may: 'all' },
    })

    expect((await callExecute(req)).status).toBe(400)
    expect(mockedMergeUsers).not.toHaveBeenCalled()
  })

  it('refuses when the confirmed emails do not match the accounts’ CURRENT addresses', async () => {
    const { req } = makeExecuteReq({
      body: {
        confirmLoserEmail: 'loser@example.com',
        confirmSurvivorEmail: 'someone-else@example.com',
      },
      user: { id: 'staff-1', may: 'all' },
    })

    expect((await callExecute(req)).status).toBe(400)
    expect(mockedMergeUsers).not.toHaveBeenCalled()
  })
})

describe('executeMergeEndpoint: a successful execution', () => {
  it('runs the merge, marks the request completed, and journals a summary on the survivor', async () => {
    mockedMergeUsers.mockResolvedValue({
      discarded: [],
      fieldDifferences: [],
      loserEmail: 'loser@example.com',
      repointed: ['donations (2)'],
    })

    const { create, req, update } = makeExecuteReq({
      body: validExecuteBody,
      user: { id: 'staff-1', may: 'all' },
    })

    const response = await callExecute(req)
    const body = (await response.json()) as Record<string, unknown>

    expect(mockedMergeUsers).toHaveBeenCalledWith(
      expect.objectContaining({ loserId: 'loser-1', survivorId: 'survivor-1' }),
    )
    expect(body.ok).toBe(true)
    expect(body.repointed).toEqual(['donations (2)'])

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'user-merge-requests',
        data: expect.objectContaining({ status: 'completed' }),
        id: 'merge-req-1',
      }),
    )
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: 'user-journal',
        data: expect.objectContaining({ user: 'survivor-1' }),
        req: expect.objectContaining({
          user: expect.objectContaining({ id: 'staff-1' }),
        }),
      }),
    )
  })

  it('still returns success even if writing the journal entry fails', async () => {
    mockedMergeUsers.mockResolvedValue({
      discarded: [],
      fieldDifferences: [],
      loserEmail: 'loser@example.com',
      repointed: [],
    })

    const { create, req } = makeExecuteReq({
      body: validExecuteBody,
      user: { id: 'staff-1', may: 'all' },
    })
    create.mockRejectedValueOnce(new Error('journal write failed'))

    const response = await callExecute(req)
    const body = (await response.json()) as Record<string, unknown>

    expect(response.status).toBe(200)
    expect(body.ok).toBe(true)
  })
})

describe('executeMergeEndpoint: a failed execution', () => {
  it('⚠️ leaves status at confirmed (not an error state) when mergeUsers aborts partway through, so re-executing is the recovery', async () => {
    mockedMergeUsers.mockRejectedValue(
      new MergeAbortedError('field-conflict rules failed: boom'),
    )

    const { create, req, update } = makeExecuteReq({
      body: validExecuteBody,
      user: { id: 'staff-1', may: 'all' },
    })

    const response = await callExecute(req)
    const body = (await response.json()) as { errors: { message: string }[] }

    expect(response.status).toBe(500)
    expect(body.errors[0]!.message).toBe('field-conflict rules failed: boom')
    expect(update).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })

  it('reports a generic 500 for an unexpected failure, without leaking internals', async () => {
    mockedMergeUsers.mockRejectedValue(new Error('unexpected db blip'))

    const { req } = makeExecuteReq({
      body: validExecuteBody,
      user: { id: 'staff-1', may: 'all' },
    })

    const response = await callExecute(req)
    const body = (await response.json()) as { errors: { message: string }[] }

    expect(response.status).toBe(500)
    expect(body.errors[0]!.message).toBe(
      'The merge failed unexpectedly. Try again.',
    )
    expect(JSON.stringify(body)).not.toContain('unexpected db blip')
  })
})
