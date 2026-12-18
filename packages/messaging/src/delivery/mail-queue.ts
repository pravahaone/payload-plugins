import type { BasePayload, PayloadRequest } from 'payload'

import { getMessagingOptions } from '../options'
import type { OutboundEmail } from './deliver'
import type { SentMark } from './sent-mark'

/** The queue a message written inside a write waits on until it commits. */
const MAIL_QUEUE = 'mail'

/** The task that sends one queued message. */
export const DELIVER_EMAIL_TASK = 'messagingDeliverEmail'

/** The most queued messages one pass of a run claims. */
const RUN_LIMIT = 50

/**
 * How long one call sends before it stops after the pass in progress,
 * inside a serverless function's time limit; what is left stays queued for
 * the app's scheduled run of Payload's jobs.
 */
const WALL_CLOCK_BUDGET_MS = 60_000

/** The waits, in turn, for a message among `ids` whose write is still open. */
const OPEN_WRITE_WAITS_MS = [50, 150, 400, 1000, 2000]

/** The `context` key of the ids of the messages a request queued. */
const QUEUED_HERE = 'pravaha.messaging.mailQueuedHere'

/**
 * Returns whether a write's mail waits on the queue: wherever the plugin is
 * installed and not disabled.
 */
export const isMailQueued = (payload: BasePayload): boolean =>
  !getMessagingOptions(payload).disabled &&
  Boolean(
    payload.config.jobs?.tasks?.some(
      (task) => task.slug === DELIVER_EMAIL_TASK,
    ),
  )

/**
 * Queues one message in the request's transaction, and asks for the queue to
 * be run once the response is sent, once per request. A `sentMark` goes in
 * the job's input, for the job to set once it has sent the message.
 */
export const queueEmail = async (
  payload: BasePayload,
  message: OutboundEmail,
  req: PayloadRequest,
  sentMark?: SentMark,
): Promise<void> => {
  const job = await payload.jobs.queue({
    input: sentMark ? { ...message, sentMark } : message,
    overrideAccess: true,
    queue: MAIL_QUEUE,
    req,
    task: DELIVER_EMAIL_TASK,
  } as never)
  // The job's id, never the message, so a run that does not claim it is seen.
  payload.logger.info({ jobID: job.id, msg: 'messaging: mail queued' })
  runAfterResponse(payload, req, job.id)
}

/**
 * Asks the app to send what the request queued once the response is out,
 * and only that: a backlog left by others waits for the scheduled run and
 * neither delays these messages nor stretches the run past a serverless
 * function's time limit. Outside a request the app's `after` throws, and the
 * scheduled run sends it.
 */
const runAfterResponse = (
  payload: BasePayload,
  req: PayloadRequest,
  id: number | string,
): void => {
  const { afterResponse } = getMessagingOptions(payload).mail
  if (!afterResponse) return
  const asked = req.context?.[QUEUED_HERE] as (number | string)[] | undefined
  if (asked) {
    asked.push(id)
    return
  }
  const ids = [id]
  try {
    afterResponse(() => deliverQueuedMail(payload, { ids }))
    if (req.context) req.context[QUEUED_HERE] = ids
  } catch (error) {
    // Logged, since inside a request this is a fault: its mail waits for the
    // next run.
    payload.logger.info({
      err: error,
      msg: 'messaging: no response to send the mail after; the scheduled run sends it.',
    })
  }
}

/**
 * Sends what the `mail` queue holds, one message after another, the oldest
 * first, until nothing due is left or the time budget is spent; given `ids`,
 * only those messages. A message the provider refuses waits out its backoff
 * and is tried again by a later run. Safe beside the scheduled run: Payload
 * leases each job to one runner. Delivery is at least once: a run stopped
 * after the provider took a message but before its job was marked done sends
 * it again. A message among `ids` not yet found is waited for, a few seconds
 * at most: a task run after the response asks for its mail while its write
 * is open, since the app's `after` starts a task asked for inside another at
 * once.
 */
export const deliverQueuedMail = async (
  payload: BasePayload,
  { ids }: { ids?: readonly (number | string)[] } = {},
): Promise<void> => {
  // A message tried once in this call waits out its backoff, so a pass that
  // claims only those has nothing new: the queue is done for now.
  const tried = new Set<string>()
  const waits = [...OPEN_WRITE_WAITS_MS]
  const startedAt = Date.now()
  let sent = 0
  try {
    for (;;) {
      const { jobStatus, noJobsRemaining } = await payload.jobs.run({
        limit: RUN_LIMIT,
        overrideAccess: true,
        queue: MAIL_QUEUE,
        sequential: true,
        ...(ids ? { where: { id: { in: [...ids] } } } : {}),
      })
      const ran = Object.keys(jobStatus ?? {})
      payload.logger.info({ jobIDs: ran, msg: 'messaging: mail run' })
      const done = noJobsRemaining || ran.every((id) => tried.has(id))
      for (const id of ran) tried.add(id)
      if (done) {
        const wait = ids?.some((id) => !tried.has(String(id)))
          ? waits.shift()
          : undefined
        if (wait === undefined) break
        await new Promise((resolve) => setTimeout(resolve, wait))
        continue
      }
      sent += Object.values(jobStatus ?? {}).filter(
        (result) => result?.status === 'success',
      ).length
      if (Date.now() - startedAt >= WALL_CLOCK_BUDGET_MS) {
        payload.logger.info({
          msg: `messaging: ${sent} queued message(s) sent before the time budget ran out; the scheduled run sends the rest`,
          sent,
        })
        break
      }
    }
  } catch (error) {
    payload.logger.error({
      err: error,
      msg: 'messaging: the mail queue could not be run; the scheduled run will try again',
    })
  }
}
