import { APIError, type Endpoint } from 'payload'

import { readJsonBody, withTransaction } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import {
  heldRecordFields,
  repointRecords,
} from '../../account/records-registry'

// server-strings: staff — an admin reassigns records from the admin panel

/**
 * `POST /api/users/:id/reassign-records`: moves every record a profile owns
 * (across every collection the records registry tracks) to a different,
 * live profile.
 *
 * This is the staff resolution for the "regret" scenario: a member closes
 * their account, later signs up again with a different address, and now has
 * two profiles for one human, one of them holding the history. The identity
 * model rejects destructive row-collapsing merges in favor of
 * non-destructive association plus staff-mediated reassignment of individual
 * records; this endpoint is that reassignment tool.
 *
 * Not a merge. The two profile rows are untouched: neither is deleted,
 * renamed, or given the other's identity fields. Only the records a person
 * holds (`heldRecordFields`) are repointed from the FROM profile to the TO
 * profile, collection by collection. The account's own journal, staff
 * notes and second factor stay where they are. Reassignment grants nothing
 * and collapses nothing.
 *
 * Derived from the same registry `hasAnyProfileRecords` uses, so the two
 * cannot drift as collections are added: a collection this scans is exactly
 * one whose records the reclaim refusal gate treats as "this profile has
 * something to lose", and this endpoint is the tool that clears that gate.
 *
 * One transaction: a failure at any collection, or at the journal, keeps
 * nothing moved, and the answer names the step that failed.
 *
 * `reason` is required and logged, as for any staff action that overrides an
 * ordinary boundary. It is written into a `user-journal` entry on both
 * profiles (the FROM profile records what left and why, the TO profile what
 * arrived and why), so either profile's history explains the change alone.
 *
 * There is no admin UI for this endpoint; call it directly until a
 * staff-facing panel exists.
 */
export const reassignRecordsEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/reassign-records',
  handler: async (req) => {
    const { payload, routeParams } = req
    const fromId = routeParams?.id as string | undefined

    if (!hasAnyPermission(req, 'reassignUserRecords')) {
      throw new APIError(
        'Only an admin may reassign records between profiles.',
        403,
      )
    }

    if (!fromId) throw new APIError('Missing user id.', 400)

    const body = await readJsonBody<{
      collections?: unknown
      reason?: unknown
      toUserId?: unknown
    }>(req)

    const toId =
      typeof body.toUserId === 'string' || typeof body.toUserId === 'number'
        ? String(body.toUserId)
        : undefined
    const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
    const requestedCollections = Array.isArray(body.collections)
      ? body.collections.filter(
          (value): value is string => typeof value === 'string',
        )
      : undefined

    if (!toId) throw new APIError('Missing toUserId.', 400)
    if (String(fromId) === toId) {
      throw new APIError('toUserId must be a different profile.', 400)
    }
    if (!reason) {
      throw new APIError(
        'A reason is required and is logged with this action.',
        400,
      )
    }

    let step = 'looking up the source profile'

    try {
      return await withTransaction(req, async () => {
        // `trash: true`: the profile records move from is usually closed.
        const fromUser = await payload.findByID({
          collection: 'users',
          id: String(fromId),
          depth: 0,
          overrideAccess: true,
          trash: true,
          req,
        })

        step = 'looking up the destination profile'

        // No `trash: true`: records move only to a live profile, so a closed
        // one throws Payload's not-found error here.
        const toUser = await payload.findByID({
          collection: 'users',
          id: toId,
          depth: 0,
          overrideAccess: true,
          req,
        })

        step = 'scanning the records registry'

        const fields = heldRecordFields(payload).filter(
          ({ collection }) =>
            !requestedCollections || requestedCollections.includes(collection),
        )

        const reassigned: {
          collection: string
          count: number
          field: string
        }[] = []

        for (const record of fields) {
          const { collection, field } = record
          step = `reassigning ${collection}.${field}`
          const count = await repointRecords(
            payload,
            record,
            String(fromId),
            toId,
            req,
          )
          if (count > 0) reassigned.push({ collection, count, field })
        }

        step = 'writing the audit trail'

        const totalCount = reassigned.reduce((sum, row) => sum + row.count, 0)
        const summary =
          reassigned.length > 0
            ? reassigned
                .map((row) => `${row.count} ${row.collection}.${row.field}`)
                .join(', ')
            : 'nothing found to move'

        await payload.create({
          collection: 'user-journal',
          data: {
            detail: `Reassigned ${totalCount} record(s) to profile ${toId} (${summary}). Reason: ${reason}`,
            event: 'records-reassigned',
            user: fromUser.id,
          },
          depth: 0,
          overrideAccess: true,
          req,
        })

        await payload.create({
          collection: 'user-journal',
          data: {
            detail: `Received ${totalCount} record(s) reassigned from profile ${String(fromId)} (${summary}). Reason: ${reason}`,
            event: 'records-reassigned',
            user: toUser.id,
          },
          depth: 0,
          overrideAccess: true,
          req,
        })

        payload.logger.info({
          fromUserId: fromId,
          msg: 'Reassigned records between profiles',
          reassigned,
          toUserId: toId,
        })

        return Response.json({ ok: true, reassigned })
      })
    } catch (error) {
      // The transaction is already rolled back. The cause is logged here;
      // the answer names only the step, so it is public.
      payload.logger.error({
        err: error,
        fromUserId: fromId,
        msg: `Reassign-records failed while ${step}`,
        toUserId: toId,
      })

      throw new APIError(
        `Could not reassign records (failed while ${step}).`,
        500,
        { step },
        true,
      )
    }
  },
}
