import {
  createPayloadRequest,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { lockRow, withTransaction } from '@pravahaone/shared/payload'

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

  const owner = (await payload.findOne({
    collection: 'users',
    where: { 'emails.address': { equals: normalized } },
    depth: 0,
    trash: true,
    overrideAccess: true,
    req,
  })) as User | null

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
  const owner = (await payload.findOne({
    collection: 'users',
    where: { id: { equals: userId } },
    depth: 0,
    trash: true,
    overrideAccess: true,
    req,
    select: { emails: true },
  })) as null | User

  return owner?.emails ?? []
}

/**
 * Rewrites one profile's `emails` in one `users` update, since Payload updates
 * no single array row; `req` joins the caller's transaction, and without one a
 * transaction of its own is started. The row is taken before it is read, so two
 * writes to one account's addresses wait for each other instead of one losing
 * the other's row. `mutate` returning the same array or `undefined` skips the
 * write, and `extra` is written in the same update (`users.email` with
 * `isPrimary`). Access is overridden: callers are system code that has already
 * authorized.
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
  const writing = req ?? (await createPayloadRequest({ payload }))
  return withTransaction(writing, async () => {
    await lockRow(writing, { collection: 'users', id: userId })
    const current = await listEmailRows({ payload, req: writing, userId })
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
      req: writing,
    })

    return next
  })
}
