import type { TaskConfig } from 'payload'

import {
  CAPTURE_HOLD_TASK,
  captureByJob,
  LAPSE_ORDER_TASK,
  lapseOrder,
  REMIND_STAFF_TASK,
  remindStaff,
} from '../payments/hold'

type OrderInput = { orderId: string }
type Output = { result: string }

/**
 * Charge the hold behind an order nobody has reached, queued at placement
 * for the sixth day. One job per order; the capture is idempotent, so
 * staff fulfilling first and this job never charge twice.
 */
export const captureHoldTask: TaskConfig<{
  input: OrderInput
  output: Output
}> = {
  slug: CAPTURE_HOLD_TASK,
  inputSchema: [{ name: 'orderId', type: 'text', required: true }],
  outputSchema: [{ name: 'result', type: 'text' }],
  // A capture Stripe did not answer is thrown and retried, over hours,
  // well inside the day the hold has left.
  retries: { attempts: 5, backoff: { delay: 300_000, type: 'exponential' } },
  concurrency: {
    key: ({ input }) => `capture:${input.orderId}`,
    supersedes: true,
  },
  handler: async ({ input, req }) => ({
    output: { result: await captureByJob(req.payload, input.orderId, req) },
  }),
}

/**
 * Remind staff of an order still pending, queued at placement for the
 * third and fifth days. Reads the order when it runs and says nothing
 * once it has moved on.
 */
export const remindStaffTask: TaskConfig<{
  input: OrderInput & { day: number }
  output: Output
}> = {
  slug: REMIND_STAFF_TASK,
  inputSchema: [
    { name: 'orderId', type: 'text', required: true },
    { name: 'day', type: 'number', required: true },
  ],
  outputSchema: [{ name: 'result', type: 'text' }],
  retries: 2,
  handler: async ({ input, req: { payload } }) => ({
    output: { result: await remindStaff(payload, input.orderId, input.day) },
  }),
}

/**
 * Cancel an order whose declined hold was not paid again by the
 * deadline, queued when the decline was recorded.
 */
export const lapseOrderTask: TaskConfig<{ input: OrderInput; output: Output }> =
  {
    slug: LAPSE_ORDER_TASK,
    inputSchema: [{ name: 'orderId', type: 'text', required: true }],
    outputSchema: [{ name: 'result', type: 'text' }],
    retries: 2,
    handler: async ({ input, req: { payload } }) => ({
      output: { result: await lapseOrder(payload, input.orderId) },
    }),
  }
