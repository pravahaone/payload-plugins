import type { TaskConfig } from 'payload'

import { getStoreOptions } from '../options'
import {
  CAPTURE_HOLD_TASK,
  captureHoldFromJob,
  CANCEL_LAPSED_ORDER_TASK,
  cancelLapsedOrder,
  REMIND_STAFF_TASK,
  remindStaff,
} from '../payments/hold'

type OrderInput = { orderId: string }
type Output = { result: string }

/** A task's output while the plugin is `disabled`, when it does nothing. */
const DISABLED = { output: { result: 'disabled' } }

/**
 * The task that charges the hold behind an order still pending, queued at
 * placement for the sixth day. One job per order; the capture is
 * idempotent, so staff fulfilling first and this job never charge twice.
 * Does nothing while the plugin is `disabled`.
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
  handler: async ({ input, req }) =>
    getStoreOptions(req.payload).disabled
      ? DISABLED
      : {
          output: {
            result: await captureHoldFromJob(req.payload, input.orderId, req),
          },
        },
}

/**
 * The task that reminds staff of an order still pending, queued at
 * placement for the third and fifth days. Reads the order when it runs and
 * sends nothing once it has moved on, or while the plugin is `disabled`.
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
  handler: async ({ input, req }) =>
    getStoreOptions(req.payload).disabled
      ? DISABLED
      : {
          output: {
            result: await remindStaff(
              req.payload,
              input.orderId,
              input.day,
              req,
            ),
          },
        },
}

/**
 * The task that cancels an order whose declined hold was not paid again by
 * the deadline, queued when the decline was recorded. Does nothing while
 * the plugin is `disabled`.
 */
export const cancelLapsedOrderTask: TaskConfig<{
  input: OrderInput
  output: Output
}> = {
  slug: CANCEL_LAPSED_ORDER_TASK,
  inputSchema: [{ name: 'orderId', type: 'text', required: true }],
  outputSchema: [{ name: 'result', type: 'text' }],
  retries: 2,
  handler: async ({ input, req }) =>
    getStoreOptions(req.payload).disabled
      ? DISABLED
      : {
          output: {
            result: await cancelLapsedOrder(req.payload, input.orderId, req),
          },
        },
}
