import {
  isolateObjectProperty,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
} from 'payload'

import { getDisplayName } from '../../account/get-related-people'
import { lockAccounts } from '../../account/lock-accounts'
import { buildRelatedPeopleUrl } from '../../account/relationship-invitations'
import { sendAuthMessage } from '../../auth/auth-mail'
import { resolveEmailLocale } from '../../email/email-locale'
import {
  isMemberRelationshipType,
  type MemberRelationshipType,
} from '../../lib/relationship-types'
import { getProfileOptions } from '../../options'
import type { User } from '../../types'

type RelationshipType = NonNullable<User['relationships']>[number]['type']

const INVERSE_TYPE: Record<RelationshipType, RelationshipType> = {
  spouse: 'spouse',
  parent: 'children',
  children: 'parent',
  sibling: 'sibling',
  relatedTo: 'relatedTo',
  colleague: 'colleague',
  knows: 'knows',
  'handles-affairs': 'affairs-handled-by',
  'affairs-handled-by': 'handles-affairs',
}

type RelationshipEntry = { relatedUser: string; type: RelationshipType }

export const getRelationshipKey = (entry: RelationshipEntry) =>
  `${entry.type}:${entry.relatedUser}`

export const normalizeRelationships = (
  relationships: User['relationships'],
): RelationshipEntry[] => {
  if (!Array.isArray(relationships)) return []

  return relationships.flatMap((raw): RelationshipEntry[] => {
    const relatedUser =
      typeof raw.relatedUser === 'object' && raw.relatedUser !== null
        ? raw.relatedUser.id
        : raw.relatedUser

    if (typeof relatedUser !== 'string') return []

    return [{ relatedUser, type: raw.type }]
  })
}

/** The other person of every edge one list has and the other has not. */
export const getChangedRelatedUsers = (
  sent: User['relationships'],
  stored: User['relationships'],
): string[] => {
  const current = normalizeRelationships(sent)
  const previous = normalizeRelationships(stored)
  const currentKeys = new Set(current.map(getRelationshipKey))
  const previousKeys = new Set(previous.map(getRelationshipKey))
  return [
    ...current.filter((entry) => !previousKeys.has(getRelationshipKey(entry))),
    ...previous.filter((entry) => !currentKeys.has(getRelationshipKey(entry))),
  ].map((entry) => entry.relatedUser)
}

/**
 * Locks the rows `syncInverseRelationships` writes, before the save writes
 * anything: the other person of every edge added or removed, and on an
 * update this account's own, in the order of their ids. It cannot wait for
 * the mirror: the save's own edge rows refer to the other person, which
 * holds their row's key, and Payload's write of a person rewrites the key
 * too, so two saves that each add an edge to one person would each wait on
 * the other. Taken here, the second save waits before writing at all, then
 * reads the first one's mirror.
 */
export const lockRelatedRows: CollectionBeforeChangeHook<User> = async ({
  context,
  data,
  operation,
  originalDoc,
  req,
}) => {
  if (context?.skipRelationshipInverseHook) return data
  if (data?.relationships === undefined) return data
  const others = getChangedRelatedUsers(
    data.relationships,
    originalDoc?.relationships,
  ).filter((id) => id !== originalDoc?.id)
  if (others.length === 0) return data
  await lockAccounts(
    req,
    operation === 'update' && originalDoc
      ? [originalDoc.id, ...others]
      : others,
  )
  return data
}

/**
 * Keeps the inverse edge of `relationships`: staff entering "A is sibling of
 * B" also gives B "sibling of A", and removing A's edge removes B's. Most
 * types mirror to themselves; `parent` and `children`, and
 * `handles-affairs` and `affairs-handled-by`, mirror to each other
 * (`INVERSE_TYPE`). Edges are compared by type and related user, so editing
 * a note or reordering edges mirrors nothing.
 *
 * An edge of a member's type that staff add emails both people
 * (`relationshipRecorded`) once the write commits; one an accepted
 * invitation writes (`context.relationshipBy`) or a merge moves
 * (`context.relationshipsMoved`) does not.
 *
 * The other person is read and written with `trash: true`, since a closed
 * account's edges move too. Each nested write carries
 * `context: { skipRelationshipInverseHook: true }`, which stops the hook
 * mirroring back, and shares `req`'s transaction; a failure is never caught,
 * so it rolls back both sides rather than leave a one-way edge. The writes
 * override access: the plugin keeps the two sides consistent, not the staff
 * member who made the edit.
 */
export const syncInverseRelationships: CollectionAfterChangeHook<
  User
> = async ({ context, data, doc, operation, previousDoc, req }) => {
  if (context?.skipRelationshipInverseHook) return doc
  if (operation !== 'create' && operation !== 'update') return doc

  // `doc` is read as the caller, who may not read the edges; `data` holds
  // what was written, the stored edges where the caller sent none.
  const written = doc.relationships ?? data?.relationships
  if (written === undefined) return doc

  const selfId = doc.id
  const current = normalizeRelationships(written)
  const previous = normalizeRelationships(previousDoc?.relationships)

  const previousKeys = new Set(previous.map(getRelationshipKey))
  const currentKeys = new Set(current.map(getRelationshipKey))

  const added = current.filter(
    (entry) => !previousKeys.has(getRelationshipKey(entry)),
  )
  const removed = previous.filter(
    (entry) => !currentKeys.has(getRelationshipKey(entry)),
  )

  if (added.length === 0 && removed.length === 0) return doc

  const { payload } = req
  const erasing = Boolean(
    (data as { erasedAt?: unknown } | undefined)?.erasedAt,
  )
  const recordJournalEntry = (user: number | string, detail: string) =>
    payload.create({
      collection: 'user-journal' as never,
      data: { detail, event: 'relationship-changed', user } as never,
      depth: 0,
      overrideAccess: true,
      req,
    })
  const recordForBothPeople = async (
    change: 'added' | 'removed',
    entry: RelationshipEntry,
  ) => {
    if (!erasing) {
      await recordJournalEntry(
        selfId,
        `Relationship ${change}: ${entry.type} ${entry.relatedUser}.`,
      )
    }
    await recordJournalEntry(
      entry.relatedUser,
      `Relationship ${change}: ${INVERSE_TYPE[entry.type]} ${selfId}.`,
    )
  }

  // An edge staff add, not one an accepted invitation or a merge writes:
  // both people are told, so the rule is the same however it came about,
  // unless the plugin is disabled.
  const staffRecorded =
    !getProfileOptions(payload).disabled &&
    context?.relationshipBy !== 'invitation' &&
    !context?.relationshipsMoved
  const tellRecorded = (
    to: User,
    other: User,
    type: MemberRelationshipType,
  ) => {
    const locale = resolveEmailLocale(payload, {
      preferred: (to as { preferredLocale?: unknown }).preferredLocale,
    })
    return sendAuthMessage(
      payload,
      {
        email: to.email,
        kind: 'relationshipRecorded',
        locale,
        url: buildRelatedPeopleUrl(payload, locale),
        values: { name: getDisplayName(other), type },
      },
      { req },
    )
  }

  for (const entry of added) {
    if (entry.relatedUser === selfId) continue // no self-relationships to mirror
    const inverseType = INVERSE_TYPE[entry.type]
    await recordForBothPeople('added', entry)

    const target = (await payload.findByID({
      id: entry.relatedUser,
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      req,
      trash: true,
    })) as User
    if (staffRecorded && isMemberRelationshipType(entry.type)) {
      await tellRecorded(doc, target, entry.type)
      await tellRecorded(target, doc, inverseType as MemberRelationshipType)
    }
    const targetRelationships = normalizeRelationships(target.relationships)
    const alreadyMirrored = targetRelationships.some(
      (e) => e.type === inverseType && e.relatedUser === selfId,
    )
    if (alreadyMirrored) continue

    await payload.update({
      id: entry.relatedUser,
      collection: 'users',
      data: {
        relationships: [
          ...(target.relationships ?? []),
          { type: inverseType, relatedUser: selfId },
        ],
      },
      context: { skipRelationshipInverseHook: true },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
      trash: true,
    })
  }

  for (const entry of removed) {
    if (entry.relatedUser === selfId) continue
    const inverseType = INVERSE_TYPE[entry.type]
    await recordForBothPeople('removed', entry)

    const target = (await payload.findByID({
      id: entry.relatedUser,
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      req,
      trash: true,
    })) as User
    const targetRelationships = target.relationships ?? []
    const nextRelationships = targetRelationships.filter((raw) => {
      const [normalized] = normalizeRelationships([raw])
      if (!normalized) return true
      return !(
        normalized.type === inverseType && normalized.relatedUser === selfId
      )
    })
    if (nextRelationships.length === targetRelationships.length) continue

    await payload.update({
      id: entry.relatedUser,
      collection: 'users',
      data: { relationships: nextRelationships },
      context: { skipRelationshipInverseHook: true },
      depth: 0,
      overrideAccess: true,
      req: isolateObjectProperty(req, 'context'),
      trash: true,
    })
  }

  return doc
}
