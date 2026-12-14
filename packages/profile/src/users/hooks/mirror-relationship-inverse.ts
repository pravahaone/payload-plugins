import { isolateObjectProperty, type CollectionAfterChangeHook } from 'payload'

import { displayNameOf } from '../../account/related-people'
import { relatedPeopleUrl } from '../../account/relationship-invitations'
import { sendAuthMessage } from '../../auth/auth-mail'
import { emailLocaleFor } from '../../email/context'
import {
  isMemberRelationshipType,
  type MemberRelationshipType,
} from '../../lib/relationship-types'
import { profileOptions } from '../../options'
import type { User } from '../../types'

/**
 * Maintains the inverse edge for `relationships` (`fields/relationships.ts`):
 * staff entering "A is sibling of B" also gives B a matching "sibling of A"
 * entry, and removing A's edge removes B's mirror of it.
 *
 * Type-mapped, not "copy the same value". Most of the enum is symmetric
 * (spouse, sibling, relatedTo, colleague and knows mirror to themselves),
 * but parent/children is a directional pair, as is
 * `handles-affairs`/`affairs-handled-by`. `INVERSE_TYPE` is the single
 * source of truth for the mapping.
 *
 * Diffed by (type, relatedUser), not by array index or whole-array replace.
 * Editing only an edge's `note` must not touch the other side, and a PATCH
 * that reorders existing edges must not read as add-then-remove. Both
 * `previousDoc.relationships` and `doc.relationships` are reduced to a set
 * of `type:relatedUser` keys; only keys on one side and not the other are
 * mirrored.
 *
 * An edge of a member's type that staff add mails both people
 * (`relationshipRecorded`) once the write commits; one an accepted
 * invitation writes (`context.relationshipBy`) or a merge moves
 * (`context.relationshipsMoved`) does not.
 *
 * The other person is read and written with `trash: true`: a closed
 * account is in the trash, and its edges still move with this one's.
 *
 * Recursion guard: every nested `payload.update()` on the other user's
 * document carries `context: { skipRelationshipInverseHook: true }`, and the
 * hook bails when it sees that flag on its own `context`. Without it,
 * mirroring A to B would write B, which would fire this hook again and try
 * to mirror back onto A, forever.
 *
 * `req` is forwarded on every nested call so the mirror write stays in the
 * same transaction as the edit that triggered it, and a failure rolls back
 * both sides instead of leaving a one-directional edge. That is also why a
 * failure is never caught here: a nested write that fails has already
 * rolled the shared transaction back, so a hook that swallowed the error
 * would let the edit commit nothing and report success. `overrideAccess:
 * true` throughout: this runs as the system, not as whichever staff member
 * made the request, and `relatedUser`'s field access is not meant to gate an
 * internal consistency hook.
 */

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

export const relationshipKeyOf = (entry: RelationshipEntry) =>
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

export const mirrorRelationshipInverse: CollectionAfterChangeHook<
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

  const previousKeys = new Set(previous.map(relationshipKeyOf))
  const currentKeys = new Set(current.map(relationshipKeyOf))

  const added = current.filter(
    (entry) => !previousKeys.has(relationshipKeyOf(entry)),
  )
  const removed = previous.filter(
    (entry) => !currentKeys.has(relationshipKeyOf(entry)),
  )

  if (added.length === 0 && removed.length === 0) return doc

  const { payload } = req
  const erasing = Boolean(
    (data as { erasedAt?: unknown } | undefined)?.erasedAt,
  )
  const journal = (user: number | string, detail: string) =>
    payload.create({
      collection: 'user-journal' as never,
      data: { detail, event: 'relationship-changed', user } as never,
      depth: 0,
      overrideAccess: true,
      req,
    })
  const journalBoth = async (
    change: 'added' | 'removed',
    entry: RelationshipEntry,
  ) => {
    if (!erasing) {
      await journal(
        selfId,
        `Relationship ${change}: ${entry.type} ${entry.relatedUser}.`,
      )
    }
    await journal(
      entry.relatedUser,
      `Relationship ${change}: ${INVERSE_TYPE[entry.type]} ${selfId}.`,
    )
  }

  // An edge staff add, not one an accepted invitation or a merge writes:
  // both people are told, so the rule is the same however it came about,
  // unless the plugin is disabled.
  const staffRecorded =
    !profileOptions(payload).disabled &&
    context?.relationshipBy !== 'invitation' &&
    !context?.relationshipsMoved
  const tellRecorded = (
    to: User,
    other: User,
    type: MemberRelationshipType,
  ) => {
    const locale = emailLocaleFor(payload, {
      preferred: (to as { preferredLocale?: unknown }).preferredLocale,
    })
    return sendAuthMessage(
      payload,
      {
        email: to.email,
        kind: 'relationshipRecorded',
        locale,
        url: relatedPeopleUrl(payload, locale),
        values: { name: displayNameOf(other), type },
      },
      { req },
    )
  }

  for (const entry of added) {
    if (entry.relatedUser === selfId) continue // no self-relationships to mirror
    const inverseType = INVERSE_TYPE[entry.type]
    await journalBoth('added', entry)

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
    await journalBoth('removed', entry)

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
