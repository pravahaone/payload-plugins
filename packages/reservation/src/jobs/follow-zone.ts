import {
  isolateObjectProperty,
  type PayloadRequest,
  type TaskConfig,
} from 'payload'

import { idOf } from '@pravahaone/shared'
import { withTransaction } from '@pravahaone/shared/payload'
import { sameClockIn } from '@pravahaone/shared/zones'

import { sendRegistrationEmail } from '../email/registration'
import { reservationOptions } from '../options'
import { syncLinkedStayNights } from '../server/lodging'
import { lockEvent } from '../server/registration-placement'
import { queueReminder } from '../server/reminder'
import { notifyBedNeeded } from '../server/stay-notifications'
import { eventTimeZone } from '../server/time-zone'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

/** The task that keeps a corrected location's sessions on its clock. */
export const FOLLOW_ZONE_TASK = 'reservationSyncEventTimezones'

/** Stop and carry on in a new job well before a platform timeout. */
const WALL_CLOCK_BUDGET_MS = 45_000

type Session = NonNullable<Event['sessions']>[number]

const at = (value: null | string | undefined) =>
  value ? new Date(value).getTime() : NaN

/** A time on its clock in `zone`, as `followPlace` keeps it; one stored with no zone keeps its instant. */
const onClock = (
  time: string,
  stored: null | string | undefined,
  zone: string,
) =>
  stored && stored !== zone
    ? sameClockIn(time, stored, zone).toISOString()
    : time

/** The registrations whose guest hears that a session moved: those holding or waiting for a place. */
const TOLD_OF_A_MOVE = new Set(['confirmed', 'pending', 'waitlisted'])

/**
 * Tell a registration's guest its sessions moved, with the times they
 * had. A mail failure is logged and never undoes the move.
 */
const tellMoved = async (
  req: PayloadRequest,
  id: number | string,
  previous: NonNullable<Registration['sessions']>,
) => {
  try {
    await sendRegistrationEmail({
      kind: 'moved',
      links: reservationOptions(req.payload).links,
      payload: req.payload,
      previous,
      req,
      registration: (await req.payload.findByID({
        collection: REGISTRATIONS_SLUG,
        depth: 1,
        id,
        overrideAccess: true,
        req,
      })) as Registration,
    })
  } catch (error) {
    req.payload.logger.error({
      err: error,
      msg: 'reservation: failed to tell a registration its session moved',
      registrationId: String(id),
    })
  }
}

/**
 * Syncs the registrations' copies of their sessions' times with the event's,
 * writing only where one moved; their hooks then move the span, and a confirmed
 * one's reminder is queued again for the new start, since those hooks queue it
 * only on a status change. With `tell`, each moved guest holding or waiting for
 * a place is emailed the new and old times; a second run finds nothing moved. A
 * session no longer on the event keeps its copied times. A linked stay's nights
 * follow (`syncLinkedStayNights`).
 */
export const followEvent = async (
  event: Event,
  req: PayloadRequest,
  { tell = false }: { tell?: boolean } = {},
) => {
  const times = new Map<string, Session>(
    (event.sessions ?? []).map((session) => [session.id ?? '', session]),
  )
  const { docs } = await req.payload.find({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    where: { event: { equals: event.id } },
  })
  for (const registration of docs as Registration[]) {
    const rows = registration.sessions ?? []
    const sessions = rows.map((row) => {
      const now = times.get(row.session)
      return now
        ? { ...row, endTime: now.endTime, startTime: now.startTime }
        : row
    })
    if (
      sessions.every(
        (row, index) =>
          at(row.startTime) === at(rows[index]?.startTime) &&
          at(row.endTime) === at(rows[index]?.endTime),
      )
    )
      continue
    const firstStart = (list: typeof rows) =>
      Math.min(...list.map((row) => at(row.startTime)))
    const moved = (await req.payload.update({
      collection: REGISTRATIONS_SLUG,
      // The plugin's own write: the guest's checks would hold it to whoever
      // saved the event, who may only manage events.
      context: { skipRegistrationHooks: true },
      // A guest told of a new start is reminded of it, sent or not.
      data: {
        sessions,
        ...(tell && firstStart(sessions) !== firstStart(rows)
          ? { reminderSentAt: null }
          : {}),
      },
      depth: 0,
      id: registration.id,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })) as Registration
    if (moved.status === 'confirmed') {
      await queueReminder({ payload: req.payload, req, registration: moved })
    }
    // The bed follows the sessions. A room not free for the new nights
    // leaves the stay where it was, and its coordinators are told: the
    // event has already moved.
    try {
      await syncLinkedStayNights({
        event,
        req: isolateObjectProperty(req, 'context'),
        registration: moved,
      })
    } catch (error) {
      if ((error as { status?: number }).status !== 409) throw error
      await notifyBedNeeded({
        eventTitle: event.title,
        guestName: moved.guest?.name ?? 'A guest',
        locationId: idOf(event.location)!,
        payload: req.payload,
        req,
        registrationId: moved.id,
      })
    }
    if (tell && TOLD_OF_A_MOVE.has(moved.status)) {
      await tellMoved(
        req,
        moved.id,
        rows.filter(
          (row, index) =>
            at(row.startTime) !== at(sessions[index]?.startTime) ||
            at(row.endTime) !== at(sessions[index]?.endTime),
        ),
      )
    }
  }
}

/** Returns whether a published event has a newer draft. */
const hasUnpublishedChanges = async (event: Event, req: PayloadRequest) =>
  event._status === 'published' &&
  (
    (await req.payload.findByID({
      collection: EVENTS_SLUG,
      depth: 0,
      draft: true,
      id: event.id,
      overrideAccess: true,
      req,
    })) as Event
  )._status === 'draft'

/**
 * Every event at the location, past ones included, written again where a
 * session's zone is not the location's: `followPlace` keeps each such time's
 * clock in the location's zone. Then each event's
 * registrations follow. A second run finds nothing to move, so a later
 * correction supersedes a pending run; past its time budget it queues
 * itself to carry on after the last event it went through, in id order; an
 * event whose write throws is left for the retry,
 * after the rest. A write starts from an event's latest version, so one
 * with unpublished changes is not written, which would publish them, and is
 * named: its registrations follow its published times on the corrected
 * clock, and the event follows when its changes are published.
 */
const followZone = async ({
  after,
  location,
  req,
}: {
  /** The last event a run before this one went through, in id order. */
  after?: null | string
  location: string
  req: PayloadRequest
}): Promise<number> => {
  const zone = await eventTimeZone(req.payload, { location }, req)
  const { docs } = await req.payload.find({
    collection: EVENTS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    sort: 'id',
    where: {
      and: [
        { location: { equals: location } },
        ...(after ? [{ id: { greater_than: after } }] : []),
      ],
    },
  })
  const startedAt = Date.now()
  let moved = 0
  let failed = 0
  const unpublished: (number | string)[] = []
  let last: null | string = after ?? null
  for (const event of docs as Event[]) {
    if (Date.now() - startedAt > WALL_CLOCK_BUDGET_MS) {
      // The next run starts after the last event this one went through.
      await req.payload.jobs.queue({
        input: { after: last, location },
        overrideAccess: true,
        task: FOLLOW_ZONE_TASK,
      } as never)
      break
    }
    last = String(event.id)
    const sessions = event.sessions ?? []
    const off = sessions.some(
      (session) => session.startTime_tz !== zone || session.endTime_tz !== zone,
    )
    try {
      // Under the event's lock, as a placement or a change takes it, so the
      // registrations read are the ones written back.
      await withTransaction(req, async () => {
        await lockEvent(req, event.id)
        if (off && (await hasUnpublishedChanges(event, req))) {
          unpublished.push(event.id)
          await followEvent(
            {
              ...event,
              sessions: sessions.map((session) => ({
                ...session,
                endTime: onClock(session.endTime, session.endTime_tz, zone),
                startTime: onClock(
                  session.startTime,
                  session.startTime_tz,
                  zone,
                ),
              })),
            },
            req,
          )
          return
        }
        const current = off
          ? ((await req.payload.update({
              collection: EVENTS_SLUG,
              // Its registrations follow below, and nobody is emailed a
              // correction of the zone (`followSessionTimes`).
              context: { followingZone: true },
              data: { sessions } as never,
              depth: 0,
              id: event.id,
              overrideAccess: true,
              req: isolateObjectProperty(req, 'context'),
            })) as unknown as Event)
          : event
        if (off) moved += 1
        await followEvent(current, req)
      })
    } catch (error) {
      failed += 1
      req.payload.logger.error({
        err: error,
        eventId: event.id,
        msg: 'reservation: an event at a corrected location could not be moved',
      })
    }
  }
  req.payload.logger.info({
    location,
    moved,
    msg: `reservation: ${moved} events at a location moved to its corrected zone`,
    zone,
  })
  if (unpublished.length > 0) {
    // Their public pages keep the old clock until staff publish them.
    req.payload.logger.warn({
      location,
      msg: `reservation: ${unpublished.length} events at a corrected location have unpublished changes and move when published`,
      unpublished,
    })
  }
  if (failed > 0) {
    throw new Error(`${failed} events at location ${location} are not moved`)
  }
  return moved
}

/**
 * One job per location whose zone was corrected (`followZoneOnCorrection`
 * queues it), so the save never waits on every event at the place.
 */
export const followZoneTask: TaskConfig<{
  input: { after?: null | string; location: string }
  output: { moved: number }
}> = {
  slug: FOLLOW_ZONE_TASK,
  inputSchema: [
    { name: 'location', type: 'text', required: true },
    { name: 'after', type: 'text' },
  ],
  outputSchema: [{ name: 'moved', type: 'number' }],
  retries: 2,
  concurrency: {
    key: ({ input }) => `follow-zone:${input.location}`,
    supersedes: true,
  },
  handler: async ({ input, req }) => ({
    output: {
      moved: await followZone({
        after: input.after,
        location: input.location,
        req,
      }),
    },
  }),
}
