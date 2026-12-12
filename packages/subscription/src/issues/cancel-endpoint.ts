import { APIError, type Endpoint } from 'payload'

import { lockRow, withTransaction } from '@pravahaone/shared/payload'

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
      throw new APIError('You may not withdraw an issue.', 403)
    }

    if (!id) throw new APIError('Missing issue id.', 400)

    const notFound = () => new APIError('Issue not found.', 404)

    // The issue is locked while its status is read and set, as the send
    // locks it to start: one that started first is found sending, and one
    // that starts after finds it in the trash.
    return withTransaction(req, async () => {
      try {
        await lockRow(req, { collection: ISSUES_SLUG, id: String(id) })
      } catch (error) {
        throw error instanceof APIError && error.status === 404
          ? notFound()
          : error
      }
      const issue = await payload.findByID({
        collection: ISSUES_SLUG,
        id: String(id),
        depth: 0,
        disableErrors: true,
        overrideAccess: true,
        req,
      })
      if (!issue) throw notFound()

      if (issue.status !== 'scheduled') {
        throw new APIError(
          'This issue has already started sending and cannot be cancelled; what has gone out has gone out.',
          409,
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
    })
  },
}
