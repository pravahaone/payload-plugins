/**
 * The relationships a member sees, ends and invites to. `colleague`, `knows`
 * and the affairs pair are staff's alone: a member never sees those rows.
 */
export const MEMBER_RELATIONSHIP_TYPES = [
  'spouse',
  'parent',
  'children',
  'sibling',
  'relatedTo',
] as const

export type MemberRelationshipType = (typeof MEMBER_RELATIONSHIP_TYPES)[number]

export const isMemberRelationshipType = (
  value: unknown,
): value is MemberRelationshipType =>
  MEMBER_RELATIONSHIP_TYPES.includes(value as MemberRelationshipType)

/**
 * A person related to a member: their account, their name, and what they are
 * to the member.
 */
export type RelatedPerson = {
  /** The account is closed: only in the member's own list, to end it. */
  closed?: boolean
  id: number | string
  name: string
  /** What this person is to the member: `parent` is the member's parent. */
  type: MemberRelationshipType
}
