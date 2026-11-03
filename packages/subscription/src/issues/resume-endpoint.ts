import type { Endpoint } from 'payload'

import { lockRow, withTransaction } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../access'
import { SEND_ISSUE_TASK } from '../jobs/send-issue'
import { ISSUES_SLUG } from '../slugs'
import type { Issue } from '../types'

// server-strings: staff — staff resume an issue from the admin panel

/**
 * The `POST /api/issues/:id/resume` endpoint, which carries a failed issue on
 * from where it stopped: nobody it mailed is mailed again, and nobody who
 * subscribed since it was made is added. Needs `resendIssues`, since it sends
 * mail. The issue is locked while its status is read and set, so a second
 * press is refused, and the job is queued in the same transaction.
 */
export const resumeIssueEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/resume',
  handler: async (req) => {
    const { payload, routeParams } = req
    const id = routeParams?.id as string | undefined

    if (!hasAnyPermission(req, 'resendIssues')) {
      return Response.json(
        { error: 'You may not resume an issue.' },
        { status: 403 },
      )
    }

    if (!id) {
      return Response.json({ error: 'Missing issue id.' }, { status: 400 })
    }

    return withTransaction(req, async () => {
      // A 404 when there is no such issue.
      await lockRow(req, { collection: ISSUES_SLUG, id: String(id) })
      const issue = (await payload.findByID({
        collection: ISSUES_SLUG,
        id: String(id),
        depth: 0,
        disableErrors: true,
        overrideAccess: true,
        req,
      })) as Issue | null

      if (issue?.status !== 'failed') {
        return Response.json(
          { error: 'Only an issue whose send failed can be resumed.' },
          { status: 409 },
        )
      }

      await payload.update({
        collection: ISSUES_SLUG,
        id: String(id),
        data: { status: 'sending' },
        depth: 0,
        overrideAccess: true,
        req,
      })
      await payload.jobs.queue({
        input: { issueId: String(id) },
        overrideAccess: true,
        req,
        task: SEND_ISSUE_TASK,
      } as never)

      return Response.json({ ok: true })
    })
  },
}
