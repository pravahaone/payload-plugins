import type { BasePayload, PayloadRequest } from 'payload'

import { hashToken } from '@pravahaone/shared/payload'

import { sendAuthMessage } from '../auth/auth-mail'
import { emailLocaleFor } from '../email/context'
import type { MemberRelationshipType } from '../lib/relationship-types'
import type { User } from '../types'

/*
 * Invitations to record a relationship (`users.relationshipInvitations`):
 * the link is not tied to the address it was mailed to, so whoever opens it
 * signs in or signs up, then accepts or declines.
 */

/** One waiting invitation, as stored on the inviter. */
export type RelationshipInvitation = {
  email?: null | string
  expiresAt: string
  id?: null | string
  invitedAt: string
  tokenHash?: null | string
  type: MemberRelationshipType
}

/** The rows of an account's invitations, hash included where it was read. */
export const invitationsOf = (account: unknown): RelationshipInvitation[] =>
  ((account as { relationshipInvitations?: RelationshipInvitation[] | null })
    .relationshipInvitations ?? []) as RelationshipInvitation[]

/**
 * The live invitation a token opens and the account that sent it, or
 * undefined for an unknown, used or expired token, or a closed inviter.
 */
export const findInvitation = async (
  payload: BasePayload,
  token: string,
  req?: PayloadRequest,
): Promise<
  undefined | { invitation: RelationshipInvitation; inviter: User }
> => {
  if (!token) return undefined
  const tokenHash = hashToken(token)
  const inviter = (await payload.findOne({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    req,
    showHiddenFields: true,
    where: { 'relationshipInvitations.tokenHash': { equals: tokenHash } },
  })) as null | User
  if (!inviter) return undefined
  const invitation = invitationsOf(inviter).find(
    (row) => row.tokenHash === tokenHash,
  )
  if (!invitation || new Date(invitation.expiresAt).getTime() <= Date.now()) {
    return undefined
  }
  return { invitation, inviter }
}

/** The page an invitation's link opens, in `locale`. */
export const invitationUrl = (
  payload: BasePayload,
  locale: string,
  token: string,
): string =>
  `${payload.config.serverURL}/${locale}/account/invitation?token=${encodeURIComponent(token)}`

/**
 * Mails an invitation to the address the member gave. Where that address
 * already has an account, the mail asks its reader to sign in to accept,
 * not to create an account; the member is never told which went out.
 */
export const sendInvitation = async ({
  hasAccount,
  locale,
  payload,
  requester,
  to,
  token,
  type,
}: {
  hasAccount: boolean
  locale: string
  payload: BasePayload
  /** The inviter as `requesterOf` words it: the reader may be a stranger. */
  requester: string
  to: string
  token: string
  type: MemberRelationshipType
}): Promise<void> =>
  sendAuthMessage(payload, {
    email: to,
    kind: hasAccount ? 'relationshipInviteSignIn' : 'relationshipInvite',
    locale,
    url: invitationUrl(payload, locale, token),
    values: { requester, type },
  })

/** The account page's section of related people, in `locale`. */
export const relatedPeopleUrl = (payload: BasePayload, locale: string) =>
  `${payload.config.serverURL}/${locale}/account#related-people`

/** Tells the inviter who accepted, so a wrong person can be removed at once. */
export const sendInvitationAccepted = async ({
  accepter,
  inviter,
  payload,
  type,
}: {
  /** Who accepted: their name, and their address masked. */
  accepter: { email: string; name: string }
  inviter: User
  payload: BasePayload
  type: MemberRelationshipType
}): Promise<void> => {
  const locale = emailLocaleFor(payload, {
    preferred: (inviter as { preferredLocale?: unknown }).preferredLocale,
  })
  await sendAuthMessage(payload, {
    email: inviter.email,
    kind: 'relationshipAccepted',
    locale,
    url: relatedPeopleUrl(payload, locale),
    values: { ...accepter, type },
  })
}
