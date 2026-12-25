import {
  isolateObjectProperty,
  type PayloadRequest,
  type TaskConfig,
} from 'payload'

import { getId } from '@pravahaone/shared'
import { withTransaction } from '@pravahaone/shared/payload'
import { changeZoneKeepingClock } from '@pravahaone/shared/zones'

import { sendRegistrationEmail } from '../email/registration'
import { getReservationOptions } from '../options'
import { getStoredGuestName, syncLinkedStayNights } from '../server/lodging'
import { getRefusalKey } from '../server/refusal-key'
import { lockEvent } from '../server/registration-placement'
import { queueReminder } from '../server/reminder'
import { sendBedNeededNotice } from '../server/stay-notifications'
import { getEventTimezone } from '../server/time-zone'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

/**
 * The slug of the task that keeps a corrected location's sessions at the same
 * clock time.
 */
export const SYNC_EVENT_TIMEZONES_TASK = 'reservationSyncEventTimezones'

/** How long a run goes before it queues a new job, well before a timeout. */
const WALL_CLOCK_BUDGET_MS = 45_000

type Session = NonNullable<Event['sessions']>[number]

const at = (value: null | string | undefined) =>
  value ? new Date(value).getTime() : NaN

/**
 * Returns a time at the same clock time in `zone`, as `setEventTimezone`
 * keeps it; one stored with no zone keeps its instant.
 */
const onClock = (
  time: string,
  stored: null | string | undefined,
  zone: string,
) =>
  stored && stored !== zone
    ? changeZoneKeepingClock(time, stored, zone).toISOString()
    : time

/**
 * The statuses whose guest is told that a session moved: those holding or
 * waiting for a place.
 */
const STATUSES_TOLD_OF_MOVE = new Set(['confirmed', 'pending', 'waitlisted'])

/**
 * Tells a registration's guest that its sessions moved, with their old times. A
 * failed email is logged and never undoes the move.
 */
const tellMoved = async (
  req: PayloadRequest,
  id: number | string,
  previous: NonNullable<Registration['sessions']>,
) => {
  try {
    await sendRegistrationEmail({
      kind: 'moved',
      links: getReservationOptions(req.payload).links,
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
 * session no longer on the event keeps its copied times. A linked stay still
 * on the event's own nights follows (`syncLinkedStayNights`); `previousZone`
 * is the zone the times were in before a correction of it.
 */
export const syncRegistrationSessions = async (
  event: Event,
  req: PayloadRequest,
  {
    previousZone,
    tell = false,
  }: { previousZone?: null | string; tell?: boolean } = {},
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
        ? {
            ...row,
            endTime: now.endTime,
            firstDay: now.firstDay ?? null,
            lastDay: now.lastDay ?? null,
            startTime: now.startTime,
          }
        : row
    })
    if (
      sessions.every(
        (row, index) =>
          Boolean(row.firstDay) === Boolean(rows[index]?.firstDay) &&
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
    // A bed on the event's own nights follows the sessions. A room not
    // free for the new nights, or a bed on other dates that now miss the
    // event, leaves the stay where it was, and its coordinators are told:
    // the event has already moved.
    try {
      await syncLinkedStayNights({
        event,
        previous: rows,
        previousZone,
        req: isolateObjectProperty(req, 'context'),
        registration: moved,
      })
    } catch (error) {
      if ((error as { status?: number }).status !== 409) throw error
      if (moved.status === 'cancelled') continue
      const reason =
        getRefusalKey(error) === 'reservation.refusals.stayOutsideEvent'
          ? 'own-dates'
          : 'no-room'
      await sendBedNeededNotice({
        eventTitle: event.title,
        guestName: await getStoredGuestName(req, moved),
        locationId: getId(event.location)!,
        // Without a stay, the guest has no bed.
        notMoved: moved.reservation ? reason : undefined,
        payload: req.payload,
        req,
        registrationId: moved.id,
      })
    }
    if (tell && STATUSES_TOLD_OF_MOVE.has(moved.status)) {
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
 * Saves again every event at the location, past ones included, where the zone
 * of a session, or of a time registration opens or closes, is not the
 * location's (`setEventTimezone` keeps each such time's clock time in the
 * location's zone); then each event's registrations
 * follow. A second run finds nothing to move, so a later correction replaces a
 * pending run. Past its time budget it queues itself to continue after the last
 * event done, in id order; an event whose write throws is left for the retry.
 *
 * A write starts from an event's latest version, so an event with unpublished
 * changes is not written (that would publish them) and is logged: its
 * registrations follow its published times, and the event follows once its
 * changes are published.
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
  const zone = await getEventTimezone(req.payload, { location }, req)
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
        task: SYNC_EVENT_TIMEZONES_TASK,
      } as never)
      break
    }
    last = String(event.id)
    const sessions = event.sessions ?? []
    // The times registration opens and closes, those that are set.
    const window = Object.fromEntries(
      (['registrationOpensAt', 'registrationClosesAt'] as const).flatMap(
        (name) =>
          event[name]
            ? [
                [name, event[name]],
                [`${name}_tz`, event[`${name}_tz`]],
              ]
            : [],
      ),
    )
    const off =
      sessions.some(
        (session) =>
          session.startTime_tz !== zone || session.endTime_tz !== zone,
      ) ||
      Object.entries(window).some(
        ([name, value]) => name.endsWith('_tz') && value !== zone,
      )
    // The zone the times were written in, which a bed's nights are read by.
    const previousZone = sessions.find(
      (session) => session.startTime_tz && session.startTime_tz !== zone,
    )?.startTime_tz
    try {
      // Under the event's lock, as a placement or a change takes it, so the
      // registrations read are the ones written back.
      await withTransaction(req, async () => {
        await lockEvent(req, event.id)
        if (off && (await hasUnpublishedChanges(event, req))) {
          unpublished.push(event.id)
          await syncRegistrationSessions(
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
            { previousZone },
          )
          return
        }
        const current = off
          ? ((await req.payload.update({
              collection: EVENTS_SLUG,
              // Its registrations follow below, and nobody is emailed a
              // correction of the zone (`syncRegistrationTimes`).
              context: { followingZone: true },
              data: { ...window, sessions } as never,
              depth: 0,
              id: event.id,
              overrideAccess: true,
              req: isolateObjectProperty(req, 'context'),
            })) as unknown as Event)
          : event
        if (off) moved += 1
        await syncRegistrationSessions(current, req, { previousZone })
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
 * The task that moves sessions to a location's corrected time zone, one job per
 * location (`queueSessionTimezoneSync` queues it), so the save never waits on
 * every event there.
 */
export const syncEventTimezonesTask: TaskConfig<{
  input: { after?: null | string; location: string }
  output: { moved: number }
}> = {
  slug: SYNC_EVENT_TIMEZONES_TASK,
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
