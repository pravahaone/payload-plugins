import type { BasePayload } from 'payload'

import { getMessagingOptions } from '../options'

/**
 * Runs `task` once the response is sent, through `mail.afterResponse`
 * (Next's `after`), and before the answer where there is none or outside a
 * request. A failure is logged with `msg` and never thrown, so the answer
 * is the same whether the task works or not.
 *
 * A route that gives the same answer for every address uses it for the work
 * only some addresses cause, so that the answer's timing does not tell
 * which.
 */
export const runTaskAfterResponse = async (
  payload: BasePayload,
  task: () => Promise<void>,
  msg: string,
): Promise<void> => {
  const run = () =>
    task().catch((error: unknown) => {
      payload.logger.error({ err: error, msg })
    })
  const later = getMessagingOptions(payload).mail.afterResponse
  if (later) {
    try {
      later(run)
      return
    } catch {
      // Outside a request there is no response to wait for.
    }
  }
  await run()
}
