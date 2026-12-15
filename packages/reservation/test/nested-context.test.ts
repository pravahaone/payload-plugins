import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { PayloadRequest } from 'payload'

// What a Local API call given `req` does to it (Payload's
// `createPayloadRequest`): `req.context` becomes a new object, its own
// context merged over the old.
const seenInside: unknown[] = []
const nestedWrite = (req: PayloadRequest) => {
  seenInside.push(req.context.outer)
  req.context = { ...req.context, inner: true }
}

// Payload's dataloader closes over the request that made it, so a read at
// depth 1 or more inside a nested write gives that request's `context` a new
// object, with the same flags, through `createPayloadRequest`.
const dataloader = vi.hoisted(() => ({
  outer: null as null | { context: object },
}))

const followEventStub = vi.hoisted(() => ({
  run: null as
    | null
    | ((event: unknown, req: PayloadRequest) => Promise<void> | void),
}))

vi.mock('../src/server/promotion', () => ({
  PROMOTION_REASONS: { cancellation: 'cancellation' },
  promoteWaitlistFor: async ({ req }: { req: PayloadRequest }) => {
    nestedWrite(req)
    if (dataloader.outer)
      dataloader.outer.context = { ...dataloader.outer.context }
    return 2
  },
}))

vi.mock('../src/server/lodging', () => ({
  cancelLinkedStay: async ({ req }: { req: PayloadRequest }) =>
    nestedWrite(req),
  ensureLinkedStay: async ({ req }: { req: PayloadRequest }) => {
    nestedWrite(req)
    return { id: 9 }
  },
  queueLinkedStay: async () => {},
  syncLinkedStayNights: async ({ req }: { req: PayloadRequest }) =>
    nestedWrite(req),
  syncLinkedStayParty: async ({ req }: { req: PayloadRequest }) =>
    nestedWrite(req),
}))

vi.mock('../src/server/reminder', () => ({ queueReminder: async () => {} }))

vi.mock('../src/jobs/sync-event-timezones-task', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../src/jobs/sync-event-timezones-task')
    >()
  return {
    ...actual,
    syncRegistrationSessions: (event: never, req: PayloadRequest) =>
      followEventStub.run ? followEventStub.run(event, req) : undefined,
  }
})

const { promoteWaitlist } = await import('../src/hooks/promote-waitlist')
const { syncLinkedStay } = await import('../src/hooks/sync-linked-stay')
const { syncRegistrationTimes } =
  await import('../src/hooks/sync-registration-times')
const { syncRegistrationSessions } = await vi.importActual<
  typeof import('../src/jobs/sync-event-timezones-task')
>('../src/jobs/sync-event-timezones-task')

const session = { id: 's1', endTime: '2027-01-01T12:00:00.000Z' }

/** A request whose context carries a flag of the outer write. */
const outerRequest = () => {
  const context = { outer: true } as Record<string, unknown>
  const req = {
    context,
    payload: {
      find: async () => ({
        docs: [
          {
            id: 1,
            sessions: [
              {
                ...session,
                session: 's1',
                startTime: '2027-01-01T09:00:00.000Z',
              },
            ],
            status: 'confirmed',
          },
        ],
      }),
      findByID: async () => ({ id: 1 }),
      update: async () => ({ id: 1, status: 'cancelled' }),
    },
  } as unknown as PayloadRequest
  return { context, req }
}

/** The outer write's context after a hook: its own object, its own flags. */
const expectKept = (req: PayloadRequest, context: object) => {
  expect(seenInside).toEqual([true])
  expect(req.context).toBe(context)
  expect(req.context.inner).toBeUndefined()
}

const hookArgs = (req: PayloadRequest, args: Record<string, unknown>) =>
  ({ context: req.context, req, ...args }) as never

beforeEach(() => {
  seenInside.length = 0
  dataloader.outer = null
  followEventStub.run = null
})

describe('a nested write run by a hook', () => {
  it('sees the outer context, and the count the promotion leaves reaches the hooks after it', async () => {
    const { context, req } = outerRequest()
    await promoteWaitlist(
      hookArgs(req, {
        doc: { event: 1, status: 'cancelled' },
        operation: 'update',
        previousDoc: { status: 'confirmed' },
      }),
    )
    expectKept(req, context)
    expect(req.context.promotedOnCancellation).toBe(2)
  })

  it('leaves the promotion’s count where the staff notice reads it, when a read inside gave the request a new context', async () => {
    const { req } = outerRequest()
    dataloader.outer = req
    await promoteWaitlist(
      hookArgs(req, {
        doc: { event: 1, status: 'cancelled' },
        operation: 'update',
        previousDoc: { status: 'confirmed' },
      }),
    )
    // `sendStaffCancellationNotice` is handed `req.context` as it is then.
    expect(req.context.promotedOnCancellation).toBe(2)
    expect(req.context.outer).toBe(true)
    expect(req.context.inner).toBeUndefined()
  })

  it('keeps its context from the registration when it cancels the linked stay', async () => {
    const { context, req } = outerRequest()
    await syncLinkedStay(
      hookArgs(req, {
        doc: { status: 'cancelled' },
        operation: 'update',
        previousDoc: { status: 'confirmed' },
      }),
    )
    expectKept(req, context)
  })

  it('keeps its context from the registration when it books the linked stay', async () => {
    const { context, req } = outerRequest()
    const doc = await syncLinkedStay(
      hookArgs(req, {
        doc: {
          event: 1,
          lodging: { requested: true },
          reservation: null,
          status: 'confirmed',
        },
        operation: 'create',
      }),
    )
    expectKept(req, context)
    expect((doc as { reservation?: unknown }).reservation).toBe(9)
  })

  it('keeps its context from the registration when it copies the party to the stay', async () => {
    const { context, req } = outerRequest()
    await syncLinkedStay(
      hookArgs(req, {
        doc: { party: [{ name: 'A' }], reservation: 5, status: 'confirmed' },
        operation: 'update',
        previousDoc: { party: [], status: 'confirmed' },
      }),
    )
    expectKept(req, context)
  })

  it('keeps its context from the event when its registrations follow new times', async () => {
    const { context, req } = outerRequest()
    followEventStub.run = (_event, inner) => nestedWrite(inner)
    await syncRegistrationTimes(
      hookArgs(req, {
        doc: { _status: 'published', cancelled: false },
        operation: 'update',
      }),
    )
    expectKept(req, context)
  })

  it('keeps its context from the event when a moved registration’s stay follows', async () => {
    const { context, req } = outerRequest()
    await syncRegistrationSessions(
      {
        id: 1,
        sessions: [{ ...session, startTime: '2027-01-01T10:00:00.000Z' }],
      } as never,
      req,
    )
    expectKept(req, context)
  })
})
