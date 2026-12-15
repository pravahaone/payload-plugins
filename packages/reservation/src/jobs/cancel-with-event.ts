import {
  isolateObjectProperty,
  type PayloadRequest,
  type TaskConfig,
} from 'payload'

import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event } from '../types'

/** The slug of the task that cancels a cancelled event's registrations. */
export const CANCEL_WITH_EVENT_TASK = 'reservationCancelWithEvent'

/** How long a run goes before it queues a new job, well before a timeout. */
const WALL_CLOCK_BUDGET_MS = 45_000

/**
 * Cancels each registration of the event that holds or waits for a place, in
 * the order they were made, each in its own write through the registration's
 * hooks, so each guest is told and a linked stay follows; staff, who cancelled
 * the event, are not told once per registration (`context.eventCancelled`). An
 * event restored before the job runs keeps its registrations. Past its time
 * budget it queues itself to continue; a registration whose write throws is
 * left for the retry, after the rest.
 */
const cancelEventRegistrations = async ({
  eventId,
  req,
}: {
  eventId: number | string
  req: PayloadRequest
}): Promise<number> => {
  const event = (await req.payload.findByID({
    collection: EVENTS_SLUG,
    depth: 0,
    disableErrors: true,
    id: eventId,
    overrideAccess: true,
    req,
  })) as Event | null
  if (!event?.cancelled) return 0
  const open = await req.payload.find({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: {},
    sort: 'createdAt',
    where: {
      and: [
        { event: { equals: eventId } },
        { status: { in: ['confirmed', 'pending', 'waitlisted'] } },
      ],
    },
  })
  const startedAt = Date.now()
  let cancelled = 0
  let failed = 0
  for (const registration of open.docs) {
    if (Date.now() - startedAt > WALL_CLOCK_BUDGET_MS) {
      await req.payload.jobs.queue({
        input: { event: String(eventId) },
        overrideAccess: true,
        task: CANCEL_WITH_EVENT_TASK,
      } as never)
      return cancelled
    }
    try {
      await req.payload.update({
        collection: REGISTRATIONS_SLUG,
        id: registration.id,
        context: { eventCancelled: true },
        data: { status: 'cancelled' } as never,
        depth: 0,
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      })
      cancelled += 1
    } catch (error) {
      failed += 1
      req.payload.logger.error({
        err: error,
        msg: 'reservation: a registration of an event called off could not be cancelled',
        registrationId: registration.id,
      })
    }
  }
  if (failed > 0) {
    throw new Error(
      `${failed} registrations of event ${eventId} are still open`,
    )
  }
  return cancelled
}

/**
 * The task that cancels a cancelled event's registrations, one job per event
 * (`cancelRegistrationsWithEvent` queues it), so the save never waits on
 * hundreds of cancellations; a second queueing replaces a pending one.
 */
export const cancelWithEventTask: TaskConfig<{
  input: { event: string }
  output: { cancelled: number }
}> = {
  slug: CANCEL_WITH_EVENT_TASK,
  inputSchema: [{ name: 'event', type: 'text', required: true }],
  outputSchema: [{ name: 'cancelled', type: 'number' }],
  retries: 2,
  concurrency: {
    key: ({ input }) => `cancel-with-event:${input.event}`,
    supersedes: true,
  },
  handler: async ({ input, req }) => ({
    output: {
      cancelled: await cancelEventRegistrations({ eventId: input.event, req }),
    },
  }),
}
