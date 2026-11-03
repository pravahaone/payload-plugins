import type { Endpoint } from 'payload'

import { hasAnyPermission } from '../access'
import { ISSUES_SLUG } from '../slugs'

// server-strings: staff — staff cancel an issue from the admin panel

/**
 * The `POST /api/issues/:id/cancel` endpoint, which moves a scheduled issue to
 * the trash, where its queued job finds nothing to send. Needs `readIssues`.
 * Answers `409` once the send has started, since people may already have it.
 */
export const cancelIssueEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/cancel',
  handler: async (req) => {
    const { payload, routeParams } = req
    const id = routeParams?.id as string | undefined

    if (!hasAnyPermission(req, 'readIssues')) {
      return Response.json(
        { error: 'You may not withdraw an issue.' },
        { status: 403 },
      )
    }

    if (!id) {
      return Response.json({ error: 'Missing issue id.' }, { status: 400 })
    }

    let issue
    try {
      issue = await payload.findByID({
        collection: ISSUES_SLUG,
        id: String(id),
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch {
      return Response.json({ error: 'Issue not found.' }, { status: 404 })
    }

    if (issue.status !== 'scheduled') {
      return Response.json(
        {
          error:
            'This issue has already started sending and cannot be cancelled; what has gone out has gone out.',
        },
        { status: 409 },
      )
    }

    // Into the trash, not deleted: the digest job reads it there as the
    // slot it held, so a cancelled digest is not made again an hour later.
    await payload.update({
      collection: ISSUES_SLUG,
      id: String(id),
      data: { deletedAt: new Date().toISOString() },
      depth: 0,
      overrideAccess: true,
      req,
    })

    return Response.json({ ok: true })
  },
}
