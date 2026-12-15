import type { CollectionAfterChangeHook, Field, TypeWithID } from 'payload'

import { canUpdateUsersField } from '../access'
import { addAncestorTiers, type Tier } from '../lib/tiers'
import { tr } from '../translations/labels'

// server-strings: staff — journal entries are read in `/admin`

/**
 * Returns the person's tiers, as the app declared them (`tiers`). Whoever edits
 * people sets them, never the person; reading is the users collection's rule
 * (the person, and whoever reads people). Stored with every tier each one
 * implies, so a query for `volunteer` finds a coordinator too. Not declared to
 * Better Auth, so `/update-user` cannot write it.
 */
export const tiersField = (tiers: readonly Tier[]): Field => ({
  name: 'tiers',
  type: 'select',
  hasMany: true,
  label: tr('profile:tiers'),
  options: tiers.map(({ label, value }) => ({ label, value })),
  // Generated as `string[]`, not a union of this app's codes, so a
  // package's types and every app's stay assignable.
  jsonSchema: [({ jsonSchema: { enum: _codes, ...schema } }) => schema],
  access: { create: canUpdateUsersField, update: canUpdateUsersField },
  hooks: {
    beforeChange: [
      ({ value }) =>
        Array.isArray(value)
          ? addAncestorTiers(value as string[], tiers)
          : value,
    ],
  },
  admin: {
    description: tr('profile:tiersDescription'),
    position: 'sidebar',
  },
})

const sameTiers = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && [...a].sort().join() === [...b].sort().join()

const listed = (values: readonly string[]) =>
  values.length > 0 ? values.join(', ') : 'none'

/**
 * Records every change of a person's tiers in their journal, as stored
 * after the parents were added: who changed it is the entry's author. Written
 * on the request's transaction, so a failure to write it fails the change.
 */
export const recordTierChanges: CollectionAfterChangeHook<
  TypeWithID & { tiers?: null | string[] }
> = async ({ data, doc, previousDoc, req }) => {
  // Erasure clears the tiers in the write that journals the erasure itself.
  if ((data as { erasedAt?: unknown } | undefined)?.erasedAt) return doc
  // `previousDoc` is read past access; `doc` as the caller, who may write
  // tiers without reading them, so the stored value is read back then.
  const before = previousDoc?.tiers ?? []
  let after = doc.tiers
  if (!Array.isArray(after)) {
    if (!data || !('tiers' in data)) return doc
    const stored = (await req.payload.findByID({
      collection: 'users',
      depth: 0,
      id: doc.id,
      overrideAccess: true,
      req,
      select: { tiers: true } as never,
    })) as { tiers?: string[] }
    after = stored.tiers ?? []
  }
  if (sameTiers(before, after)) return doc
  await req.payload.create({
    collection: 'user-journal' as never,
    data: {
      detail: `Tiers now ${listed(after)} (were ${listed(before)}).`,
      event: 'tiers-changed',
      user: doc.id,
    } as never,
    depth: 0,
    overrideAccess: true,
    req,
  })
  return doc
}
