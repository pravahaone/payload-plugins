import type { TaskConfig } from 'payload'

import type { RegistrationLinks } from '../email/registration'
import {
  getReminderKey,
  REMIND_REGISTRATION_TASK,
  remindRegistration,
} from '../server/reminder'

type Input = { id: string }
type Output = { result: string }

/**
 * Returns the task that emails a confirmed registration its reminder, with the
 * ticket, the event's `reminderHoursBefore` (else the plugin's
 * `deadlines.reminderHoursBefore`) before the first session attended. One job
 * per registration, replaced by a later queueing of the same one.
 */
export const remindRegistrationTask = (
  links: RegistrationLinks,
): TaskConfig<{ input: Input; output: Output }> => ({
  slug: REMIND_REGISTRATION_TASK,
  inputSchema: [{ name: 'id', type: 'text', required: true }],
  outputSchema: [{ name: 'result', type: 'text' }],
  retries: 2,
  concurrency: {
    key: ({ input }) => getReminderKey(input.id),
    supersedes: true,
  },
  handler: async ({ input, req: { payload } }) => ({
    output: {
      result: await remindRegistration({ id: input.id, links, payload }),
    },
  }),
})
