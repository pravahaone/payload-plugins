import { createPayloadRequest, isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest } from 'payload'

import { deliverQueuedMail } from '@pravahaone/payload-messaging/server'
import { withTransaction } from '@pravahaone/shared/payload'

import {
  sendRegistrationEmail,
  type RegistrationLinks,
} from '../email/registration'
import { reservationOptions } from '../options'
import { REGISTRATIONS_SLUG } from '../slugs'
import type { Registration } from '../types'

/** The task that mails a registration's reminder before its first session. */
export const REMIND_TASK = 'reservationRemindRegistration'

/** When a registration's reminder should go: the site's hours before its start, or now. */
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
 * Queue the reminder for a confirmed registration. One job per
 * registration: a second queueing supersedes the pending one, so a
 * registration confirmed, cancelled and reconfirmed is reminded once, at
 * the right time. A registration already inside the window is reminded
 * at once, which is what a late confirmation deserves.
 */
export const queueReminder = async ({
  payload,
  req,
  registration,
}: {
  payload: Payload
  req?: PayloadRequest
  registration: Pick<Registration, 'id' | 'startTime'>
}): Promise<void> => {
  await payload.jobs.queue({
    input: { id: String(registration.id) },
    req,
    task: REMIND_TASK,
    waitUntil: remindAt(
      registration.startTime,
      reservationOptions(payload).deadlines.reminderHoursBefore,
    ),
    overrideAccess: true,
  } as never)
}

/**
 * Emails a registration its reminder, unless it is no longer confirmed, has
 * already been reminded, or its event is over or cancelled. Sets
 * `reminderSentAt` with the email queued in the same transaction, then sends
 * it, so a job that runs twice sends once.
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
