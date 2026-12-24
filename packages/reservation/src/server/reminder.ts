import { createPayloadRequest, isolateObjectProperty } from 'payload'
import type {
  CollectionAfterChangeHook,
  Payload,
  PayloadRequest,
} from 'payload'

import { deliverQueuedMail } from '@pravahaone/payload-messaging/server'
import { withTransaction } from '@pravahaone/shared/payload'

import {
  getRegistrationRecipient,
  sendRegistrationEmail,
  type RegistrationLinks,
} from '../email/registration'
import { getReservationOptions } from '../options'
import { EVENTS_SLUG, REGISTRATIONS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

/**
 * The slug of the task that emails a registration's reminder before its first
 * session.
 */
export const REMIND_REGISTRATION_TASK = 'reservationRemindRegistration'

/**
 * Returns the concurrency key of a registration's reminder: one pending per
 * registration.
 */
export const getReminderKey = (id: string): string => `remind:${id}`

/**
 * Returns when a registration's reminder is sent: `hoursBefore` its start, or
 * now.
 */
const remindAt = (
  startTime: null | string | undefined,
  hoursBefore: number,
  now = Date.now(),
): Date =>
  new Date(
    Math.max(
      now,
      (startTime ? new Date(startTime).getTime() : now) -
        hoursBefore * 60 * 60 * 1000,
    ),
  )

/**
 * Returns the hours before its start a registration is reminded: its event's
 * own, else the plugin's `deadlines.reminderHoursBefore`.
 */
const getReminderHours = async (
  payload: Payload,
  event: Registration['event'],
  req?: PayloadRequest,
): Promise<number> => {
  const read =
    typeof event === 'object'
      ? event
      : ((await payload
          .findByID({
            collection: EVENTS_SLUG,
            depth: 0,
            id: event,
            overrideAccess: true,
            req,
            select: { reminderHoursBefore: true },
          })
          .catch(() => null)) as null | Pick<Event, 'reminderHoursBefore'>)
  const own = read?.reminderHoursBefore
  return typeof own === 'number'
    ? own
    : getReservationOptions(payload).deadlines.reminderHoursBefore
}

/**
 * Queues the reminder for a confirmed registration, at its event's
 * `reminderHoursBefore`, else the plugin's, before its start. One job per
 * registration: a second queueing replaces the pending one, so a registration
 * confirmed, cancelled and confirmed again is reminded once, at the right time.
 * A registration already inside that time is reminded at once.
 */
export const queueReminder = async ({
  payload,
  req,
  registration,
}: {
  payload: Payload
  req?: PayloadRequest
  registration: Pick<Registration, 'event' | 'id' | 'startTime'>
}): Promise<void> => {
  await payload.jobs.queue({
    input: { id: String(registration.id) },
    req,
    task: REMIND_REGISTRATION_TASK,
    waitUntil: remindAt(
      registration.startTime,
      await getReminderHours(payload, registration.event, req),
    ),
    overrideAccess: true,
  } as never)
}

/**
 * Queues again, on a published save of an event, the reminder of each confirmed
 * registration not yet reminded whose pending reminder is not at the time the
 * event's hours now give, so a changed or cleared `reminderHoursBefore` moves
 * it. Every published save checks, since the previous document a publish sees
 * is the last draft. The job replaces the pending one, and `reminderSentAt`
 * keeps a reminder from being sent twice.
 */
export const requeueReminders: CollectionAfterChangeHook<Event> = async ({
  context,
  doc,
  operation,
  req,
}) => {
  if (context?.skipRegistrationHooks) return doc
  if (operation !== 'update' || doc._status !== 'published' || doc.cancelled)
    return doc
  const { docs } = await req.payload.find({
    collection: REGISTRATIONS_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { id: true, startTime: true },
    where: {
      and: [
        { event: { equals: doc.id } },
        { status: { equals: 'confirmed' } },
        { reminderSentAt: { exists: false } },
      ],
    },
  })
  if (docs.length === 0) return doc
  const { docs: pending } = await req.payload.find({
    collection: 'payload-jobs',
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { concurrencyKey: true, waitUntil: true },
    where: {
      and: [
        { taskSlug: { equals: REMIND_REGISTRATION_TASK } },
        {
          concurrencyKey: {
            in: docs.map((registration) =>
              getReminderKey(String(registration.id)),
            ),
          },
        },
        { processingUntil: { exists: false } },
        { completedAt: { exists: false } },
      ],
    },
  })
  const queuedAt = new Map(
    (
      pending as { concurrencyKey?: null | string; waitUntil?: null | string }[]
    ).map((job) => [job.concurrencyKey, Date.parse(job.waitUntil ?? '')]),
  )
  const hours = await getReminderHours(req.payload, doc, req)
  const now = Date.now()
  for (const registration of docs as Pick<Registration, 'id' | 'startTime'>[]) {
    const queued = queuedAt.get(getReminderKey(String(registration.id)))
    // A reminder due already counts as due now, as a new one would be.
    if (
      queued !== undefined &&
      Math.max(queued, now) ===
        remindAt(registration.startTime, hours, now).getTime()
    )
      continue
    await queueReminder({
      payload: req.payload,
      req,
      registration: { ...registration, event: doc },
    })
  }
  return doc
}

/**
 * Emails a registration its reminder, unless it is no longer confirmed, has
 * already been reminded, has no address to write to, or its event is over or
 * cancelled. Sets `reminderSentAt` with the email queued in the same
 * transaction, then sends it, so a job that runs twice sends once.
 */
export const remindRegistration = async ({
  id,
  links,
  payload,
}: {
  id: string
  links: RegistrationLinks
  payload: Payload
}): Promise<'sent' | 'skipped'> => {
  const registration = (await payload.findByID({
    collection: REGISTRATIONS_SLUG,
    id,
    depth: 1,
    overrideAccess: true,
  })) as Registration
  if (
    registration.status !== 'confirmed' ||
    (typeof registration.event === 'object' && registration.event?.cancelled) ||
    registration.reminderSentAt ||
    !getRegistrationRecipient(registration) ||
    (registration.endTime &&
      new Date(registration.endTime).getTime() < Date.now())
  ) {
    return 'skipped'
  }
  const req = await createPayloadRequest({ payload })
  await withTransaction(req, async () => {
    await payload.update({
      collection: REGISTRATIONS_SLUG,
      id,
      context: {
        skipLinkedStay: true,
        skipRegistrationMail: true,
        skipRegistrationHooks: true,
      },
      data: { reminderSentAt: new Date().toISOString() },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
    await sendRegistrationEmail({
      kind: 'reminder',
      links,
      payload,
      req,
      registration,
    })
  })
  await deliverQueuedMail(payload)
  return 'sent'
}
