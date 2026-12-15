import { APIError, isolateObjectProperty, type Endpoint } from 'payload'

import {
  getConfirmationExpiry,
  createToken,
  getTransactionKv,
  hashToken,
  readJsonBody,
  createRefusalError,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import { getMaskedRequester } from '../../account/email-add-link'
import { getDisplayName } from '../../account/get-related-people'
import { lockAccounts } from '../../account/lock-accounts'
import {
  getInvitation,
  getInvitations,
  buildInvitationUrl,
  sendInvitation,
  sendInvitationAccepted,
} from '../../account/relationship-invitations'
import { getEmailOwner, normalizeEmail } from '../../account/user-emails'
import { resolveEmailLocale } from '../../email/email-locale'
import { isMemberRelationshipType } from '../../lib/relationship-types'
import {
  INVITATIONS_PER_DAY,
  MAX_PENDING_INVITATIONS,
} from '../../lib/row-limits'
import type { User } from '../../types'

const DAY_MS = 24 * 60 * 60 * 1000

const invalidLink = () =>
  createRefusalError(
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
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const body = await readJsonBody<{ email?: unknown; type?: unknown }>(req)
    if (!isMemberRelationshipType(body.type)) {
      // server-string: a request no page sends
      throw new APIError('Missing relationship.', 400)
    }
    const email =
      typeof body.email === 'string' ? normalizeEmail(body.email) : ''
    if (email && !email.includes('@')) {
      throw createRefusalError(
        400,
        'profile.refusals.fields.invalidEmail',
        'That does not look like an email address.',
      )
    }

    const token = createToken()
    // The list is read once the row is taken, so an invitation sent at the
    // same moment is in it and written back with this one.
    const own = await withTransaction(req, async () => {
      await lockAccounts(req, [user.id])
      const account = await ownAccount(req)
      const waiting = getInvitations(account)
      if (waiting.length >= MAX_PENDING_INVITATIONS) {
        throw createRefusalError(
          400,
          'profile.refusals.tooManyInvitations',
          `At most ${MAX_PENDING_INVITATIONS} invitations can wait at once. Withdraw one first.`,
          { max: MAX_PENDING_INVITATIONS },
        )
      }

      // A count per member over the 24 hours since the first, whatever the
      // addresses, as phone codes are counted: a calendar day would be the
      // server's, not the member's. A stored count with no `since` starts
      // again.
      const now = Date.now()
      const countKey = `profile:invitations:${user.id}`
      // On the transaction's own connection, under the lock.
      const store = getTransactionKv(req)
      const sent = await store.get<{ count: number; since?: number }>(countKey)
      const { count, since } =
        sent && typeof sent.since === 'number' && now - sent.since < DAY_MS
          ? { count: sent.count, since: sent.since }
          : { count: 0, since: now }
      if (count >= INVITATIONS_PER_DAY) {
        throw createRefusalError(
          429,
          'profile.refusals.invitationsToday',
          'Too many invitations were sent today. Try again tomorrow.',
        )
      }
      await store.set(countKey, { count: count + 1, since })

      await payload.update({
        collection: 'users',
        data: {
          relationshipInvitations: [
            ...waiting,
            {
              email: email || null,
              expiresAt: getConfirmationExpiry(),
              invitedAt: new Date().toISOString(),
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
      return account
    })

    const locale = resolveEmailLocale(payload, {
      preferred: (own as { preferredLocale?: unknown }).preferredLocale,
    })
    // Whether the mail left, so the page says it was sent only when it was.
    // A provider's refusal does not depend on whether the address has an
    // account, and a reserved address is skipped without a throw, so this
    // tells nothing about the address.
    let mailed = false
    if (email) {
      try {
        const holder = (await getEmailOwner({ address: email, payload, req }))
          ?.owner
        await sendInvitation({
          hasAccount: Boolean(holder && !holder.deletedAt && !holder.erasedAt),
          locale,
          payload,
          requester: getMaskedRequester(own),
          to: email,
          token,
          type: body.type,
        })
        mailed = true
      } catch (error) {
        // Logged; the answer says only that the mail did not leave.
        payload.logger.error({
          err: error,
          msg: 'relationship-invitations: failed to send the invitation',
          userId: user.id,
        })
      }
    }

    // answer: the invitation's link, for the member to copy, and whether it was mailed
    return Response.json({
      mailed,
      ok: true,
      url: buildInvitationUrl(payload, locale, token),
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
    const user = requireUser(req, 'profile.refusals.signInRequired')
    const body = await readJsonBody<{ id?: unknown }>(req)
    // Read once the row is taken, so an invitation answered at the same
    // moment is not written back.
    await withTransaction(req, async () => {
      await lockAccounts(req, [user.id])
      const rows = getInvitations(await ownAccount(req))
      const kept = rows.filter((row) => row.id !== body.id)
      if (kept.length === rows.length) return
      await req.payload.update({
        collection: 'users',
        data: { relationshipInvitations: kept } as never,
        depth: 0,
        id: user.id,
        overrideAccess: true,
        req,
      })
    })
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
    const found = await getInvitation(req.payload, token, req)
    if (!found) throw invalidLink()
    const { invitation, inviter } = found
    const reader = req.user
      ? ((await ownAccount(req)) as User & { createdAt?: string })
      : null
    // answer: the inviter's name, the relationship, and the reader's standing
    return Response.json({
      inviter: getDisplayName(inviter),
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
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')
    const { accept, token } = await tokenIn(req)
    const found = await getInvitation(payload, token, req)
    if (!found) throw invalidLink()
    if (String(found.inviter.id) === String(user.id)) {
      throw createRefusalError(
        400,
        'profile.refusals.ownInvitation',
        'This is your own invitation. Send the link to the person you invited.',
      )
    }

    // Both people's rows are taken before the inviter is read again: the
    // inviter's lists may have changed since, and the mirror is written on
    // the reader. A link answered twice at once is used once.
    const { invitation, inviter, recording } = await withTransaction(
      req,
      async () => {
        await lockAccounts(req, [found.inviter.id, user.id])
        const current = await getInvitation(payload, token, req)
        if (
          !current ||
          String(current.inviter.id) !== String(found.inviter.id)
        ) {
          throw invalidLink()
        }
        const already = (current.inviter.relationships ?? []).some(
          (row) =>
            row.type === current.invitation.type &&
            String(
              typeof row.relatedUser === 'object'
                ? row.relatedUser?.id
                : row.relatedUser,
            ) === String(user.id),
        )
        const adding = accept && !already
        await payload.update({
          collection: 'users',
          context: { relationshipBy: 'invitation' },
          data: {
            relationshipInvitations: getInvitations(current.inviter).filter(
              (row) => row.tokenHash !== current.invitation.tokenHash,
            ),
            ...(adding
              ? {
                  relationships: [
                    ...(current.inviter.relationships ?? []),
                    { relatedUser: user.id, type: current.invitation.type },
                  ],
                }
              : {}),
          } as never,
          depth: 0,
          id: current.inviter.id,
          overrideAccess: true,
          req: isolateObjectProperty(req, 'context'),
        })
        return { ...current, recording: adding }
      },
    )
    if (!accept) return Response.json({ ok: true })

    if (recording) {
      try {
        await sendInvitationAccepted({
          accepter: {
            email: getMaskedRequester(user),
            name: getDisplayName(user),
          },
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
        (await getEmailOwner({ address: invited, payload, req }))?.owner.id,
      ) === String(user.id)
    // answer: done, and the invited address where the reader's account lacks it
    return Response.json({
      addEmail: invited && !holds ? invited : undefined,
      inviter: getDisplayName(inviter),
      ok: true,
      type: invitation.type,
    })
  },
}
