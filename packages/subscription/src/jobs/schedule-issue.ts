import type { TaskConfig } from 'payload'

import { scheduleIssue } from '../issues/create-issue'
import { SCHEDULE_ISSUE_TASK } from '../slugs'

type Input = {
  collection: string
  except?: { accounts?: (number | string)[]; emails?: string[] } | null
  id: string
  kind?: 'reminder' | 'resend' | null
  reason?: null | string
}

/**
 * The `subscriptionScheduleIssue` task, which runs `scheduleIssue`, for code
 * that queues it by slug rather than importing the plugin: another plugin, or
 * the app's own job. One run per document at a time, so two reminders queued
 * together make one issue.
 */
export const scheduleIssueTask: TaskConfig<{
  input: Input
  output: { issue: string }
}> = {
  slug: SCHEDULE_ISSUE_TASK,
  inputSchema: [
    { name: 'collection', type: 'text', required: true },
    { name: 'id', type: 'text', required: true },
    { name: 'kind', type: 'text' },
    { name: 'reason', type: 'text' },
    { name: 'except', type: 'json' },
  ],
  outputSchema: [{ name: 'issue', type: 'text' }],
  retries: 0,
  concurrency: {
    key: ({ input }) => `schedule-issue:${input.collection}:${input.id}`,
  },
  handler: async ({ input, req }) => {
    const issue = await scheduleIssue({
      collection: input.collection,
      except: input.except ?? undefined,
      id: input.id,
      kind: input.kind ?? 'resend',
      payload: req.payload,
      reason: input.reason ?? undefined,
      req,
    })
    return { output: { issue: issue ? String(issue.id) : '' } }
  },
}
