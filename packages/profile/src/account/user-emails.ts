import type { Payload, PayloadRequest } from 'payload'

import type { User } from '../types'

/*
 * Helpers for `users.emails`, the verified-address array. Every read passes
 * `trash: true`: a closed account's addresses stay claimed through the
 * recovery window, and a plain `users` query hides trashed rows.
 */

/** One row of `users.emails`. */
export type UserEmailRow = NonNullable<User['emails']>[number]

/** An address as `users.emails` stores it: trimmed and lowercased. */
export const normalizeEmail = (value: string): string =>
  value.trim().toLowerCase()

/**
 * The profile holding `address` anywhere in its `emails`, trashed or not,
 * plus the matching row, or undefined when nobody holds it.
 */
export const findEmailOwner = async ({
  address,
  payload,
  req,
}: {
  address: string
  payload: Payload
  req?: PayloadRequest
}): Promise<{ owner: User; row: UserEmailRow } | undefined> => {
  const normalized = normalizeEmail(address)

  if (!normalized) return undefined

  const { docs } = await payload.find({
    collection: 'users',
    where: { 'emails.address': { equals: normalized } },
    depth: 0,
    limit: 1,
    pagination: false,
    trash: true,
    overrideAccess: true,
    req,
  })

  const owner = docs[0] as User | undefined

  if (!owner) return undefined

  const row = (owner.emails ?? []).find(
    (candidate) => candidate.address === normalized,
  )

  // A stored address `normalizeEmail` would not produce counts as unclaimed.
  if (!row) return undefined

  return { owner, row }
}

/**
 * Returns every verified address on one profile, trashed or not. `[]` for a
 * profile that does not exist.
 */
export const listEmailRows = async ({
  payload,
  req,
  userId,
}: {
  payload: Payload
  req?: PayloadRequest
  userId: number | string
}): Promise<UserEmailRow[]> => {
  const { docs } = await payload.find({
    collection: 'users',
    where: { id: { equals: userId } },
    depth: 0,
    limit: 1,
    pagination: false,
    trash: true,
    overrideAccess: true,
    req,
    select: { emails: true },
  })

  return (docs[0] as User | undefined)?.emails ?? []
}

/**
 * Read-modify-write of one profile's `emails` in one `users` update, since
 * Payload patches no single array row; `req` joins the caller's transaction.
 * `mutate` returning the same array or `undefined` skips the write, and
 * `extra` rides in the same update (`users.email` with `isPrimary`). Access
 * is overridden: callers are system code that has already authorized.
 */
export const updateEmailRows = async ({
  extra,
  mutate,
  payload,
  req,
  userId,
}: {
  extra?: Record<string, unknown>
  mutate: (rows: UserEmailRow[]) => undefined | UserEmailRow[]
  payload: Payload
  req?: PayloadRequest
  userId: number | string
}): Promise<UserEmailRow[]> => {
  const current = await listEmailRows({ payload, req, userId })
  const next = mutate(current)

  if (next === undefined || (next === current && !extra)) return current

  const data: Record<string, unknown> = { ...(extra ?? {}) }
  if (next !== current) data.emails = next

  await payload.update({
    collection: 'users',
    id: userId,
    data,
    depth: 0,
    trash: true,
    overrideAccess: true,
    req,
  })

  return next
}
