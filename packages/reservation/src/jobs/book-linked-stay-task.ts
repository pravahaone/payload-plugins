import type { TaskConfig } from 'payload'

import { bookLinkedStay, BOOK_LINKED_STAY_TASK } from '../server/lodging'

type Input = { registration: string }
type Output = { result: string }

/**
 * The task that books the bed of a registration confirmed other than by its own
 * request, once the confirming write has committed (`queueLinkedStay`). One job
 * per registration: a second queueing replaces a pending one, and the booking
 * reads the registration again, so a registration confirmed twice gets one bed.
 * When no room is free, the job completes without retrying.
 */
export const bookLinkedStayTask: TaskConfig<{ input: Input; output: Output }> =
  {
    slug: BOOK_LINKED_STAY_TASK,
    inputSchema: [{ name: 'registration', type: 'text', required: true }],
    outputSchema: [{ name: 'result', type: 'text' }],
    retries: 2,
    concurrency: {
      key: ({ input }) => `linked-stay:${input.registration}`,
      supersedes: true,
    },
    handler: async ({ input, req }) => ({
      output: { result: await bookLinkedStay({ id: input.registration, req }) },
    }),
  }
