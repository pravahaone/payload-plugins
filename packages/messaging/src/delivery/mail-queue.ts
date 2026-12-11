import type { BasePayload, PayloadRequest } from 'payload'

import { messagingOptions } from '../options'
import type { OutboundEmail } from './deliver'

/** The queue a message written inside a write waits on until the write commits. */
const MAIL_QUEUE = 'mail'

/** The task that sends one queued message. */
export const DELIVER_EMAIL_TASK = 'messagingDeliverEmail'

/** The most queued messages one pass of a run claims. */
const RUN_LIMIT = 50

/** The most passes one run makes; what is left waits for the scheduled run. */
const RUN_PASSES = 4

/** Set on a request's context once a run is asked for after its response. */
const RUN_ASKED = 'pravaha.messaging.mailRunAsked'

/**
 * Whether a write's mail waits on the queue: wherever the plugin is and is
 * not disabled.
 */
export const mailIsQueued = (payload: BasePayload): boolean =>
  !messagingOptions(payload).disabled &&
  Boolean(
    payload.config.jobs?.tasks?.some(
      (task) => task.slug === DELIVER_EMAIL_TASK,
    ),
  )

/**
 * Queue one message in the request's transaction, and ask for the queue to
 * be run once the response is sent, once per request.
 */
export const queueEmail = async (
  payload: BasePayload,
  message: OutboundEmail,
  req: PayloadRequest,
): Promise<void> => {
  const job = await payload.jobs.queue({
    input: message,
    overrideAccess: true,
    queue: MAIL_QUEUE,
    req,
    task: DELIVER_EMAIL_TASK,
  } as never)
  // The job's id, never the message, so a run that does not claim it is seen.
  payload.logger.info({ jobID: job.id, msg: 'messaging: mail queued' })
  runAfterResponse(payload, req)
}

/**
 * Ask the site to send the queue once the response is out. Outside a
 * request the site's `after` throws, and the scheduled run sends it.
 */
const runAfterResponse = (payload: BasePayload, req: PayloadRequest): void => {
  const { afterResponse } = messagingOptions(payload).mail
  if (!afterResponse || req.context?.[RUN_ASKED]) return
  try {
    afterResponse(() => deliverQueuedMail(payload))
    if (req.context) req.context[RUN_ASKED] = true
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
 * Send what the `mail` queue holds, one message after another, the oldest
 * first, until it is empty or the run has made its passes. A message the
 * provider refuses waits out its backoff and is tried again by a later
 * run. Safe beside the scheduled run: Payload leases each job to one
 * runner.
 */
export const deliverQueuedMail = async (
  payload: BasePayload,
): Promise<void> => {
  try {
    for (let pass = 0; pass < RUN_PASSES; pass += 1) {
      const { jobStatus, noJobsRemaining } = await payload.jobs.run({
        limit: RUN_LIMIT,
        overrideAccess: true,
        queue: MAIL_QUEUE,
        sequential: true,
      })
      payload.logger.info({
        jobIDs: Object.keys(jobStatus ?? {}),
        msg: 'messaging: mail run',
      })
      if (noJobsRemaining) break
    }
  } catch (error) {
    payload.logger.error({
      err: error,
      msg: 'messaging: the mail queue could not be run; the scheduled run will try again',
    })
  }
}
