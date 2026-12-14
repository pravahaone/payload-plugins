import { isolateObjectProperty, type PayloadRequest } from 'payload'

import { afterAnswer } from '@pravahaone/payload-messaging/server'

/**
 * Runs `task` once the route has answered, through the messaging plugin's
 * `afterAnswer`, with a request of its own: the answered request's
 * transaction is over, and its context is empty, since mail the answered
 * request queued is being sent already and mail queued with it would wait
 * for the scheduled run. A failure is logged with `msg` and never thrown.
 *
 * A route that answers alike whatever the address or number uses it for
 * all the work that differs by address, so the answer's timing tells
 * nothing about who holds it.
 */
export const afterAnswerWith = async (
  req: PayloadRequest,
  task: (later: PayloadRequest) => Promise<void>,
  msg: string,
): Promise<void> => {
  const later = isolateObjectProperty(req, ['context', 'transactionID'])
  later.context = {}
  delete later.transactionID
  await afterAnswer(req.payload, () => task(later), msg)
}
