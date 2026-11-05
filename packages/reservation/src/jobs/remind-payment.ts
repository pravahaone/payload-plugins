import type { TaskConfig } from 'payload'

import type { RegistrationLinks } from '../email/registration'
import type { BookingCollection } from '../server/checkout'
import { REMIND_PAYMENT_TASK, remindPayment } from '../server/payment-reminder'

type Input = { collection: BookingCollection; id: string }
type Output = { result: string }

/**
 * Returns the task that reminds a booking (a registration or a stay) of what it
 * still owes and how to pay, the price's set number of days before its start
 * (`remindPayment`). One job per booking, replaced by a later queueing of the
 * same one.
 */
export const remindPaymentTask = (
  links: RegistrationLinks,
): TaskConfig<{ input: Input; output: Output }> => ({
  slug: REMIND_PAYMENT_TASK,
  inputSchema: [
    { name: 'collection', type: 'text', required: true },
    { name: 'id', type: 'text', required: true },
  ],
  outputSchema: [{ name: 'result', type: 'text' }],
  retries: 2,
  concurrency: {
    key: ({ input }) => `remind-payment:${input.collection}:${input.id}`,
    supersedes: true,
  },
  handler: async ({ input, req: { payload } }) => ({
    output: {
      result: await remindPayment({
        collection: input.collection,
        id: input.id,
        links,
        payload,
      }),
    },
  }),
})
