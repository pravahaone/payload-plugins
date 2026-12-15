import type { Payload, PayloadRequest } from 'payload'

import {
  isMemberRelationshipType,
  type RelatedPerson,
} from '../lib/relationship-types'
import type { User } from '../types'
import { normalizeRelationships } from '../users/hooks/sync-inverse-relationships'

/**
 * Returns an account's name, else its address with only the first letter and
 * the domain showing.
 */
export const getDisplayName = (account: {
  email?: null | string
  name?: null | string
}): string => {
  if (account.name?.trim()) return account.name.trim()
  const [mailbox = '', domain = ''] = (account.email ?? '').split('@')
  return `${mailbox.slice(0, 1)}•••@${domain}`
}

/**
 * Returns the people related to an account, in the member's types only, without
 * the staff note. A closed account is left out unless `closed` asks for it, as
 * the member's own list does, so the member can still end it.
 */
export const getAccountRelatedPeople = async (
  payload: Payload,
  userId: number | string,
  req?: PayloadRequest,
  { closed = false }: { closed?: boolean } = {},
): Promise<RelatedPerson[]> => {
  const account = (await payload.findByID({
    collection: 'users',
    depth: 0,
    id: userId,
    overrideAccess: true,
    req,
    select: { relationships: true } as never,
  })) as Pick<User, 'relationships'>
  const edges = normalizeRelationships(account.relationships).flatMap((edge) =>
    isMemberRelationshipType(edge.type)
      ? [{ relatedUser: edge.relatedUser, type: edge.type }]
      : [],
  )
  if (edges.length === 0) return []
  const people = await payload.find({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { deletedAt: true, email: true, name: true } as never,
    trash: closed,
    where: { id: { in: edges.map((edge) => edge.relatedUser) } },
  })
  const byId = new Map(
    (
      people.docs as (Pick<User, 'email' | 'id' | 'name'> & {
        deletedAt?: null | string
      })[]
    ).map((person) => [String(person.id), person]),
  )
  return edges.flatMap((edge) => {
    const person = byId.get(edge.relatedUser)
    if (!person) return []
    return [
      {
        id: person.id,
        name: getDisplayName(person),
        type: edge.type,
        ...(person.deletedAt ? { closed: true } : {}),
      },
    ]
  })
}

/**
 * Returns the people related to the request's signed-in member; none for a
 * visitor. A form that suggests names, such as a booking form, reads it.
 */
export const getRelatedPeople = (
  req: PayloadRequest,
): Promise<RelatedPerson[]> =>
  req.user
    ? getAccountRelatedPeople(req.payload, req.user.id, req)
    : Promise.resolve([])

export type { RelatedPerson } from '../lib/relationship-types'
