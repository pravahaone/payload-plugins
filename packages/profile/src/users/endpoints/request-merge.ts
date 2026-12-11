import type { Endpoint } from 'payload'

import {
  confirmationExpiry,
  createToken,
  hashToken,
  readJsonBody,
} from '@pravahaone/shared/payload'

import { hasAnyPermission } from '../../access'
import {
  isMergeRequestDead,
  sendMergeConfirmationEmail,
} from '../../account/merge-requests'
import type { User, UserMergeRequest } from '../../types'

// server-strings: staff — staff start a merge from the admin panel

/**
 * The `POST /api/users/:id/merge-requests` endpoint, with which staff start
 * a merge from the surviving account's document, naming the duplicate by
 * email. It creates a `user-merge-requests` row and emails a confirmation
 * link to both accounts; `executeMergeEndpoint` runs the merge once both
 * sides confirm.
 *
 * Its answer says when no account has the address, unlike the self-service
 * endpoints: the caller is staff, who can search the users collection.
 */
export const requestMergeEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/merge-requests',
  handler: async (req) => {
    const { payload, routeParams, user } = req
    const survivorId = routeParams?.id as string | undefined

    if (!user || !hasAnyPermission(req, 'mergeUsers', 'manageUserRecords')) {
      return Response.json(
        { message: 'Only staff may start a merge.' },
        { status: 403 },
      )
    }

    if (!survivorId) {
      return Response.json({ message: 'Missing user id.' }, { status: 400 })
    }

    const body = await readJsonBody<{ loserEmail?: unknown; note?: unknown }>(
      req,
    )

    const loserEmail =
      typeof body.loserEmail === 'string'
        ? body.loserEmail.trim().toLowerCase()
        : ''
    const note = typeof body.note === 'string' ? body.note : undefined

    if (!loserEmail) {
      return Response.json(
        { message: 'Enter the duplicate account’s email address.' },
        { status: 400 },
      )
    }

    let survivor: User
    try {
      survivor = (await payload.findByID({
        id: String(survivorId),
        collection: 'users',
        depth: 0,
        overrideAccess: true,
        req,
      })) as User
    } catch {
      return Response.json({ message: 'Account not found.' }, { status: 404 })
    }

    if (survivor.email.toLowerCase() === loserEmail) {
      return Response.json(
        { message: 'That is this account’s own email address.' },
        { status: 400 },
      )
    }

    const loserSearch = await payload.find({
      collection: 'users',
      where: { email: { equals: loserEmail } },
      depth: 0,
      limit: 1,
      pagination: false,
      overrideAccess: true,
      req,
    })
    const loser = loserSearch.docs[0] as User | undefined

    if (!loser) {
      return Response.json(
        { message: 'No account found with that email address.' },
        { status: 404 },
      )
    }

    const existing = await payload.find({
      collection: 'user-merge-requests',
      where: {
        and: [
          { status: { in: ['pending', 'confirmed'] } },
          {
            or: [
              { survivor: { equals: survivor.id } },
              { survivor: { equals: loser.id } },
              { loser: { equals: survivor.id } },
              { loser: { equals: loser.id } },
            ],
          },
        ],
      },
      depth: 0,
      limit: 1,
      pagination: false,
      overrideAccess: true,
      req,
    })

    const existingRequest = existing.docs[0] as UserMergeRequest | undefined

    if (existingRequest) {
      // Self-healing expiry, not a refusal. A `pending` request whose
      // unconfirmed side's token has died can never reach `confirmed`, and
      // nothing sweeps this collection on a schedule, so without this check
      // a merge between the same two accounts would stay blocked forever by
      // a link nobody can click. Mark it `expired` and start a fresh one.
      if (isMergeRequestDead(existingRequest)) {
        await payload.update({
          id: existingRequest.id,
          collection: 'user-merge-requests',
          data: { status: 'expired' },
          depth: 0,
          overrideAccess: true,
          req,
        })
      } else {
        return Response.json(
          {
            existingMergeRequestId: existingRequest.id,
            message:
              'One of these accounts already has a merge request in progress.',
          },
          { status: 409 },
        )
      }
    }

    const survivorToken = createToken()
    const loserToken = createToken()
    const tokenExpiresAt = confirmationExpiry()

    const mergeRequest = await payload.create({
      collection: 'user-merge-requests',
      data: {
        loser: loser.id,
        loserEmailSnapshot: loser.email,
        loserTokenHash: hashToken(loserToken),
        loserTokenExpiresAt: tokenExpiresAt,
        note,
        status: 'pending',
        survivor: survivor.id,
        survivorEmailSnapshot: survivor.email,
        survivorTokenHash: hashToken(survivorToken),
        survivorTokenExpiresAt: tokenExpiresAt,
      },
      overrideAccess: true,
      req,
    })

    const emailResults = await Promise.allSettled([
      sendMergeConfirmationEmail({
        mergeRequestId: mergeRequest.id,
        otherEmail: loser.email,
        payload,
        side: 'survivor',
        to: survivor.email,
        token: survivorToken,
      }),
      sendMergeConfirmationEmail({
        mergeRequestId: mergeRequest.id,
        otherEmail: survivor.email,
        payload,
        side: 'loser',
        to: loser.email,
        token: loserToken,
      }),
    ])

    const failedSides = emailResults
      .map((result, index) => ({
        result,
        side: index === 0 ? 'survivor' : 'loser',
      }))
      .filter(({ result }) => result.status === 'rejected')
      .map(({ side }) => side)

    if (failedSides.length > 0) {
      payload.logger.error(
        { failedSides, mergeRequestId: mergeRequest.id },
        'request-merge: one or more confirmation emails failed to send',
      )
    }

    return Response.json({
      failedSides: failedSides.length > 0 ? failedSides : undefined,
      mergeRequestId: mergeRequest.id,
      ok: true,
    })
  },
}
