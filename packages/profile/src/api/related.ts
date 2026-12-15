import type {
  MemberRelationshipType,
  RelatedPerson,
} from '@pravahaone/payload-profile/lib'
import { read, send, type Outcome } from '@pravahaone/shared'

/** The people related to the signed-in member; nothing where the server did not answer. */
export const relatedPeopleOf = async (): Promise<null | RelatedPerson[]> =>
  (await read<{ people: RelatedPerson[] }>('/users/related-people'))?.people ??
  null

/** End one of the member's relationships, on both people. */
export const endRelationship = (
  relatedUser: number | string,
  type: MemberRelationshipType,
): Promise<Outcome<unknown>> =>
  send('/users/end-relationship', 'POST', { relatedUser, type })

/** Invite someone to be recorded as the member's `type`, mailing `email` where given; the answer carries the link to copy, and whether the mail left. */
export const inviteRelative = (
  type: MemberRelationshipType,
  email?: string,
): Promise<Outcome<{ mailed: boolean; url: string }>> =>
  send('/users/relationship-invitations', 'POST', { email, type })

/** Withdraw one of the member's waiting invitations. */
export const cancelInvitation = (id: string): Promise<Outcome<unknown>> =>
  send('/users/cancel-relationship-invitation', 'POST', { id })

/** What an invitation's page shows: who invites, as what, and where the reader stands. */
export type InvitationPreview = {
  inviter: string
  newAccount: boolean
  own: boolean
  type: MemberRelationshipType
}

/** Read an invitation from its link, signed in or not. */
export const previewInvitation = (
  token: string,
): Promise<Outcome<InvitationPreview>> =>
  send('/users/preview-relationship-invitation', 'POST', { token })

/**
 * Accepts or declines an invitation as the signed-in reader; an accept names
 * the invited address where the account lacks it.
 */
export const answerInvitation = (
  token: string,
  accept: boolean,
): Promise<Outcome<{ addEmail?: string }>> =>
  send('/users/answer-relationship-invitation', 'POST', { accept, token })
