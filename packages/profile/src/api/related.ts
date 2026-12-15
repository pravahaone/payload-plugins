import type {
  MemberRelationshipType,
  RelatedPerson,
} from '@pravahaone/payload-profile/lib'
import { fetchJson, postJson, type Outcome } from '@pravahaone/shared'

/** Returns the signed-in member's related people; null if the server fails. */
export const fetchRelatedPeople = async (): Promise<null | RelatedPerson[]> =>
  (await fetchJson<{ people: RelatedPerson[] }>('/users/related-people'))
    ?.people ?? null

/** Ends one of the member's relationships, on both people. */
export const endRelationship = (
  relatedUser: number | string,
  type: MemberRelationshipType,
): Promise<Outcome<unknown>> =>
  postJson('/users/end-relationship', 'POST', { relatedUser, type })

/**
 * Invites someone to be recorded as the member's `type`, mailing `email` where
 * given; the answer carries the link to copy, and whether the mail left.
 */
export const inviteRelative = (
  type: MemberRelationshipType,
  email?: string,
): Promise<Outcome<{ mailed: boolean; url: string }>> =>
  postJson('/users/relationship-invitations', 'POST', { email, type })

/** Withdraws one of the member's waiting invitations. */
export const cancelInvitation = (id: string): Promise<Outcome<unknown>> =>
  postJson('/users/cancel-relationship-invitation', 'POST', { id })

/** An invitation as its page shows it: inviter, type and the reader's state. */
export type InvitationPreview = {
  inviter: string
  newAccount: boolean
  own: boolean
  type: MemberRelationshipType
}

/** Reads an invitation from its link, signed in or not. */
export const fetchInvitationPreview = (
  token: string,
): Promise<Outcome<InvitationPreview>> =>
  postJson('/users/preview-relationship-invitation', 'POST', { token })

/**
 * Accepts or declines an invitation as the signed-in reader; an accept names
 * the invited address where the account lacks it.
 */
export const answerInvitation = (
  token: string,
  accept: boolean,
): Promise<Outcome<{ addEmail?: string }>> =>
  postJson('/users/answer-relationship-invitation', 'POST', { accept, token })
