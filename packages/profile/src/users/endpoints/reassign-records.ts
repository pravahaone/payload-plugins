import type { Endpoint } from 'payload'

import { readJsonBody } from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import {
  repointRecords,
  userRecordFields,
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
 * renamed, or given the other's identity fields. Only the relationship
 * fields the registry tracks (every `relationTo: 'users'` field not excluded
 * via `custom.excludeFromRecordsRegistry`) are repointed from the FROM
 * profile to the TO profile, collection by collection. Reassignment grants
 * nothing and collapses nothing.
 *
 * Derived from the same registry `hasAnyProfileRecords` uses, so the two
 * cannot drift as collections are added: a collection this scans is exactly
 * one whose records the reclaim refusal gate treats as "this profile has
 * something to lose", and this endpoint is the tool that clears that gate.
 *
 * Sequential, not `Promise.all`: a partially reassigned set of records (some
 * collections moved, one failed partway) is a bad state for staff to be in
 * without knowing where it stopped. Each collection's bulk update is awaited
 * in turn; the first failure aborts the loop and the response names the step
 * that failed.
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
      return Response.json(
        { error: 'Only an admin may reassign records between profiles.' },
        { status: 403 },
      )
    }

    if (!fromId) {
      return Response.json({ error: 'Missing user id.' }, { status: 400 })
    }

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

    if (!toId) {
      return Response.json({ error: 'Missing toUserId.' }, { status: 400 })
    }
    if (String(fromId) === toId) {
      return Response.json(
        { error: 'toUserId must be a different profile.' },
        { status: 400 },
      )
    }
    if (!reason) {
      return Response.json(
        { error: 'A reason is required and is logged with this action.' },
        { status: 400 },
      )
    }

    let step = 'looking up the source profile'

    try {
      // `trash: true`: the FROM profile is usually closed (that is the regret
      // scenario), so it must stay visible here.
      const fromUser = await payload.findByID({
        collection: 'users',
        id: String(fromId),
        depth: 0,
        overrideAccess: true,
        trash: true,
        req,
      })

      step = 'looking up the destination profile'

      // No `trash: true` here, deliberately: the destination must be a live
      // profile. If it is only in the trash, this lookup throws Payload's
      // not-found error, which is the right outcome, because reassigning
      // records onto a closed profile recreates the lockout this tool exists
      // to resolve.
      const toUser = await payload.findByID({
        collection: 'users',
        id: toId,
        depth: 0,
        overrideAccess: true,
        req,
      })

      step = 'scanning the records registry'

      const fields = userRecordFields(payload).filter(
        ({ collection }) =>
          !requestedCollections || requestedCollections.includes(collection),
      )

      const reassigned: { collection: string; count: number; field: string }[] =
        []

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
    } catch (error) {
      payload.logger.error({
        err: error,
        fromUserId: fromId,
        msg: `Reassign-records failed while ${step}`,
        toUserId: toId,
      })

      return Response.json(
        { error: `Could not reassign records (failed while ${step}).` },
        { status: 500 },
      )
    }
  },
}
