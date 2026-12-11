import { isolateObjectProperty, type Endpoint } from 'payload'

import {
  confirmationExpiry,
  createToken,
  hashToken,
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import { requesterOf } from '../../account/email-add-link'
import { displayNameOf } from '../../account/related-people'
import {
  findInvitation,
  invitationsOf,
  invitationUrl,
  sendInvitation,
  sendInvitationAccepted,
} from '../../account/relationship-invitations'
import { findEmailOwner, normalizeEmail } from '../../account/user-emails'
import { emailLocaleFor } from '../../email/context'
import { isMemberRelationshipType } from '../../lib/relationship-types'
import {
  INVITATIONS_PER_DAY,
  MAX_PENDING_INVITATIONS,
} from '../../lib/row-limits'
import type { User } from '../../types'

const invalidLink = () =>
  refusalResponse(
    400,
    'profile.refusals.linkInvalid',
    'That link is no longer valid.',
  )

const tokenIn = async (req: Parameters<Endpoint['handler']>[0]) => {
  const body = await readJsonBody<{ accept?: unknown; token?: unknown }>(req)
  return {
    accept: body.accept === true,
    token: typeof body.token === 'string' ? body.token : '',
  }
}

/** Returns the member's own document, read past field access. */
const ownAccount = (req: Parameters<Endpoint['handler']>[0]) =>
  req.payload.findByID({
    collection: 'users',
    depth: 0,
    id: req.user!.id,
    overrideAccess: true,
    req,
  }) as Promise<User>

/**
 * The `POST /api/users/relationship-invitations` endpoint, with which the
 * signed-in member invites someone to be recorded as related to them, `{ type,
 * email? }`, where `type` is what that person would be to the member. With an
 * address, the link is mailed there; with none, the member copies it. The
 * answer carries the link either way and never says whether the address has an
 * account.
 */
export const inviteRelationshipEndpoint: Endpoint = {
  method: 'post',
  path: '/relationship-invitations',
  handler: async (req) => {
    const { payload, user } = req
    if (!user) return signInRequired('profile.refusals.signInRequired')

    const body = await readJsonBody<{ email?: unknown; type?: unknown }>(req)
    if (!isMemberRelationshipType(body.type)) {
      // server-string: a request no page sends
      return Response.json(
        { message: 'Missing relationship.' },
        { status: 400 },
      )
    }
    const email =
      typeof body.email === 'string' ? normalizeEmail(body.email) : ''
    if (email && !email.includes('@')) {
      return refusalResponse(
        400,
        'profile.refusals.fields.invalidEmail',
        'That does not look like an email address.',
      )
    }

    const own = await ownAccount(req)
    const waiting = invitationsOf(own)
    if (waiting.length >= MAX_PENDING_INVITATIONS) {
      return refusalResponse(
        400,
        'profile.refusals.tooManyInvitations',
        `At most ${MAX_PENDING_INVITATIONS} invitations can wait at once. Withdraw one first.`,
        { values: { max: MAX_PENDING_INVITATIONS } },
      )
    }

    // A count a day per member, whatever the addresses.
    const today = new Date().toISOString().slice(0, 10)
    const countKey = `profile:invitations:${user.id}`
    const sent = await payload.kv.get<{ count: number; day: string }>(countKey)
    const count = sent?.day === today ? sent.count : 0
    if (count >= INVITATIONS_PER_DAY) {
      return refusalResponse(
        429,
        'profile.refusals.invitationsToday',
        'Too many invitations were sent today. Try again tomorrow.',
      )
    }
    await payload.kv.set(countKey, { count: count + 1, day: today })

    const token = createToken()
    const now = new Date().toISOString()
    await payload.update({
      collection: 'users',
      data: {
        relationshipInvitations: [
          ...waiting,
          {
            email: email || null,
            expiresAt: confirmationExpiry(),
            invitedAt: now,
            tokenHash: hashToken(token),
            type: body.type,
          },
        ],
      } as never,
      depth: 0,
      id: user.id,
      overrideAccess: true,
      req,
    })

    const locale = emailLocaleFor(payload, {
      preferred: (own as { preferredLocale?: unknown }).preferredLocale,
    })
    if (email) {
      try {
        const holder = (await findEmailOwner({ address: email, payload, req }))
          ?.owner
        await sendInvitation({
          hasAccount: Boolean(holder && !holder.deletedAt && !holder.erasedAt),
          locale,
          payload,
          requester: requesterOf(own),
          to: email,
          token,
          type: body.type,
        })
      } catch (error) {
        // Logged, never surfaced: the answer is the same for every address.
        payload.logger.error({
          err: error,
          msg: 'relationship-invitations: failed to send the invitation',
          userId: user.id,
        })
      }
    }

    // answer: the invitation's link, for the member to copy
    return Response.json({
      ok: true,
      url: invitationUrl(payload, locale, token),
    })
  },
}

/**
 * The `POST /api/users/cancel-relationship-invitation` endpoint, with which
 * the member withdraws one of their invitations, `{ id }`.
 */
export const cancelRelationshipInvitationEndpoint: Endpoint = {
  method: 'post',
  path: '/cancel-relationship-invitation',
  handler: async (req) => {
    if (!req.user) return signInRequired('profile.refusals.signInRequired')
    const body = await readJsonBody<{ id?: unknown }>(req)
    const own = await ownAccount(req)
    const rows = invitationsOf(own)
    const kept = rows.filter((row) => row.id !== body.id)
    if (kept.length !== rows.length) {
      await req.payload.update({
        collection: 'users',
        data: { relationshipInvitations: kept } as never,
        depth: 0,
        id: own.id,
        overrideAccess: true,
        req,
      })
    }
    return Response.json({ ok: true })
  },
}

/**
 * The `POST /api/users/preview-relationship-invitation` endpoint, which answers
 * what an invitation's page shows, `{ token }`, with or without a session: the
 * inviter's name and the relationship, nothing else about them. For a signed-in
 * reader, whether the invitation is their own, and whether their account was
 * created after the invitation was sent, which the page stops on.
 */
export const previewRelationshipInvitationEndpoint: Endpoint = {
  method: 'post',
  path: '/preview-relationship-invitation',
  handler: async (req) => {
    const { token } = await tokenIn(req)
    const found = await findInvitation(req.payload, token, req)
    if (!found) return invalidLink()
    const { invitation, inviter } = found
    const reader = req.user
      ? ((await ownAccount(req)) as User & { createdAt?: string })
      : null
    // answer: the inviter's name, the relationship, and the reader's standing
    return Response.json({
      inviter: displayNameOf(inviter),
      newAccount: Boolean(
        reader?.createdAt &&
        new Date(reader.createdAt).getTime() >
          new Date(invitation.invitedAt).getTime(),
      ),
      own: Boolean(reader && String(reader.id) === String(inviter.id)),
      type: invitation.type,
    })
  },
}

/**
 * The `POST /api/users/answer-relationship-invitation` endpoint, with which the
 * signed-in reader of an invitation accepts or declines it, `{ token, accept
 * }`. Either way the invitation and its address go. On accept the relationship
 * is written on the inviter and mirrored on the reader, both journals get an
 * entry, and the inviter is mailed who accepted. The answer names the invited
 * address where the reader's account does not hold it, for the page to offer
 * adding it.
 */
export const answerRelationshipInvitationEndpoint: Endpoint = {
  method: 'post',
  path: '/answer-relationship-invitation',
  handler: async (req) => {
    const { payload, user } = req
    if (!user) return signInRequired('profile.refusals.signInRequired')
    const { accept, token } = await tokenIn(req)
    const found = await findInvitation(payload, token, req)
    if (!found) return invalidLink()
    const { invitation, inviter } = found
    if (String(inviter.id) === String(user.id)) {
      return refusalResponse(
        400,
        'profile.refusals.ownInvitation',
        'This is your own invitation. Send the link to the person you invited.',
      )
    }

    const already = (inviter.relationships ?? []).some(
      (row) =>
        row.type === invitation.type &&
        String(
          typeof row.relatedUser === 'object'
            ? row.relatedUser?.id
            : row.relatedUser,
        ) === String(user.id),
    )
    const recording = accept && !already
    await payload.update({
      collection: 'users',
      context: { relationshipBy: 'invitation' },
      data: {
        relationshipInvitations: invitationsOf(inviter).filter(
          (row) => row.tokenHash !== invitation.tokenHash,
        ),
        ...(recording
          ? {
              relationships: [
                ...(inviter.relationships ?? []),
                { relatedUser: user.id, type: invitation.type },
              ],
            }
          : {}),
      } as never,
      depth: 0,
      id: inviter.id,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
    })
    if (!accept) return Response.json({ ok: true })

    if (recording) {
      try {
        await sendInvitationAccepted({
          accepter: { email: requesterOf(user), name: displayNameOf(user) },
          inviter,
          payload,
          type: invitation.type,
        })
      } catch (error) {
        payload.logger.error({
          err: error,
          msg: 'relationship-invitations: failed to tell the inviter',
          userId: inviter.id,
        })
      }
    }

    const invited = invitation.email
    const holds =
      invited &&
      String(
        (await findEmailOwner({ address: invited, payload, req }))?.owner.id,
      ) === String(user.id)
    // answer: done, and the invited address where the reader's account lacks it
    return Response.json({
      addEmail: invited && !holds ? invited : undefined,
      inviter: displayNameOf(inviter),
      ok: true,
      type: invitation.type,
    })
  },
}
