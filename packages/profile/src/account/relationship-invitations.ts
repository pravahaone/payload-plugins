import type { BasePayload, PayloadRequest } from 'payload'

import { hashToken } from '@pravahaone/shared/payload'

import { sendAuthMessage } from '../auth/auth-mail'
import { resolveEmailLocale } from '../email/email-locale'
import type { MemberRelationshipType } from '../lib/relationship-types'
import { getSiteOrigin } from '../lib/site-origin'
import type { User } from '../types'

/** One waiting invitation, as stored on the inviter. */
export type RelationshipInvitation = {
  email?: null | string
  expiresAt: string
  id?: null | string
  invitedAt: string
  tokenHash?: null | string
  type: MemberRelationshipType
}

/**
 * Returns the rows of an account's invitations, hash included where it was
 * read.
 */
export const getInvitations = (account: unknown): RelationshipInvitation[] =>
  ((account as { relationshipInvitations?: RelationshipInvitation[] | null })
    .relationshipInvitations ?? []) as RelationshipInvitation[]

/**
 * Returns the live invitation a token opens and the account that sent it, or
 * undefined for an unknown, used or expired token, or a closed inviter.
 */
export const getInvitation = async (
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
  const invitation = getInvitations(inviter).find(
    (row) => row.tokenHash === tokenHash,
  )
  if (!invitation || new Date(invitation.expiresAt).getTime() <= Date.now()) {
    return undefined
  }
  return { invitation, inviter }
}

/** Returns the page an invitation's link opens, in `locale`. */
export const buildInvitationUrl = (
  payload: BasePayload,
  locale: string,
  token: string,
): string =>
  `${getSiteOrigin(payload)}/${locale}/account/invitation?token=${encodeURIComponent(token)}`

/**
 * Emails an invitation to record a relationship to the address the member
 * gave. Where that address already has an account, the email asks its reader
 * to sign in to accept, not to create an account; the member is never told
 * which went out. The link is not tied to the address: whoever opens it signs
 * in or signs up, then accepts or declines.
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
  /**
   * The inviter, masked by `getMaskedRequester`: the reader may be a
   * stranger.
   */
  requester: string
  to: string
  token: string
  type: MemberRelationshipType
}): Promise<void> =>
  sendAuthMessage(payload, {
    email: to,
    kind: hasAccount ? 'relationshipInviteSignIn' : 'relationshipInvite',
    locale,
    url: buildInvitationUrl(payload, locale, token),
    values: { requester, type },
  })

/** Returns the account page's section of related people, in `locale`. */
export const buildRelatedPeopleUrl = (payload: BasePayload, locale: string) =>
  `${getSiteOrigin(payload)}/${locale}/account#related-people`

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
  const locale = resolveEmailLocale(payload, {
    preferred: (inviter as { preferredLocale?: unknown }).preferredLocale,
  })
  await sendAuthMessage(payload, {
    email: inviter.email,
    kind: 'relationshipAccepted',
    locale,
    url: buildRelatedPeopleUrl(payload, locale),
    values: { ...accepter, type },
  })
}
