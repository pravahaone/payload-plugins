import type { TaskConfig } from 'payload'

import { bookLinkedStay, LINKED_STAY_TASK } from '../server/lodging'

type Input = { registration: string }
type Output = { result: string }

/**
 * Book the bed of a registration confirmed after its own request, once
 * the write that confirmed it has committed (`queueLinkedStay`). One job
 * per registration: a second queueing supersedes a pending one, and the
 * booking reads the registration afresh, so a registration confirmed
 * twice is housed once. A guest with no room free is answered, not
 * retried.
 */
export const linkedStayTask: TaskConfig<{ input: Input; output: Output }> = {
  slug: LINKED_STAY_TASK,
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
