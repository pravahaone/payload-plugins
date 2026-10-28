import type { BasePayload, PayloadRequest, Where } from 'payload'

import { profileOptions } from '../options'
import type { User } from '../types'
import { hasAnyProfileRecords } from './records-registry'
import { erasureTombstone, reclaimTombstone } from './tombstones'
import { findEmailOwner, updateEmailRows } from './user-emails'

/*
 * Lazy release of an address held by a closed or erased account, checked
 * when someone claims it, never on a schedule: a soft-deleted
 * row still holds its unique `email`. Every read passes `trash: true`, since
 * Payload leaves trashed rows out by default.
 */

type Claim = { payload: BasePayload; req?: PayloadRequest }

/** When a closed account's recovery window (`recovery.windowDays`) ends. */
export const recoveryEndsAt = (
  payload: BasePayload,
  owner: Pick<User, 'deletedAt'>,
): number =>
  new Date(owner.deletedAt ?? 0).getTime() +
  profileOptions(payload).recovery.windowDays * 24 * 60 * 60 * 1000

/**
 * Whether a closed account's hold has lapsed: at once for an erased one,
 * whose address held would be retention (`suppressions` keeps it), and past
 * the recovery window (`recovery.windowDays`) for a closed one.
 */
const pastRecoveryWindow = (
  payload: BasePayload,
  owner: Pick<User, 'deletedAt' | 'erasedAt'>,
): boolean =>
  Boolean(owner.erasedAt) || Date.now() >= recoveryEndsAt(payload, owner)

/** Returns the account a value belongs to, closed ones included. */
const holderOf = async ({ payload, req }: Claim, where: Where) =>
  (
    await payload.find({
      collection: 'users',
      depth: 0,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      req,
      trash: true,
      where,
    })
  ).docs[0] as undefined | User

/**
 * Releases what a closed account holds once its hold has lapsed and
 * `keeps` (if given) says nothing more holds it: `release` writes it free.
 * True when it was released, for the caller to look again.
 */
const releaseLapsed = async (
  { payload }: Claim,
  holder: undefined | User,
  what: string,
  release: (holder: User) => Promise<unknown>,
  keeps?: (holder: User) => Promise<boolean>,
): Promise<boolean> => {
  if (!holder?.deletedAt || !pastRecoveryWindow(payload, holder)) return false
  if (!holder.erasedAt && (await keeps?.(holder))) return false
  await release(holder)
  payload.logger.info({
    msg: `Released the ${what} a closed account held`,
    reason: holder.erasedAt ? 'erased' : 'recovery-window-expired',
    userId: holder.id,
  })
  return true
}

/** Writes a released account's row, trashed as it is. */
const updateHolder = (
  { payload, req }: Claim,
  holder: User,
  data: Record<string, unknown>,
) =>
  payload.update({
    collection: 'users',
    data,
    depth: 0,
    id: holder.id,
    overrideAccess: true,
    req,
    trash: true,
  })

/**
 * Frees `users.email` from a closed account past its recovery window, or an
 * erased one at once, by writing a tombstone; called before claiming an
 * address, never on a schedule, since a trashed row still holds its unique
 * `email`. Its row in `users.emails` goes too; the profile's other
 * addresses keep their own windows.
 */
export const releaseExpiredAddressClaim = async ({
  email,
  ...claim
}: Claim & { email: string }): Promise<boolean> => {
  const address = email.trim().toLowerCase()
  if (!address) return false
  return releaseLapsed(
    claim,
    await holderOf(claim, { email: { equals: address } }),
    'email',
    (holder) =>
      updateHolder(claim, holder, {
        email: holder.erasedAt
          ? erasureTombstone(holder.id)
          : reclaimTombstone(holder.id, address),
        emails: (holder.emails ?? []).filter((row) => row.address !== address),
      }),
  )
}

/**
 * Frees an address in `users.emails` from a closed account past its recovery
 * window, or an erased one at once; the primary row mirrors `users.email`,
 * so it is released as that is. A closed profile's row goes
 * only once the profile holds no records, which staff reassign first.
 */
export const releaseExpiredEmailClaim = async ({
  email,
  ...claim
}: Claim & { email: string }): Promise<boolean> => {
  const address = email.trim().toLowerCase()
  const found = address
    ? await findEmailOwner({ address, ...claim })
    : undefined
  if (found?.owner.deletedAt && found.row.isPrimary) {
    return releaseExpiredAddressClaim({ email: address, ...claim })
  }
  return releaseLapsed(
    claim,
    found?.owner,
    'address in users.emails',
    (holder) =>
      updateEmailRows({
        mutate: (rows) => rows.filter((row) => row.address !== address),
        ...claim,
        userId: holder.id,
      }),
    (holder) => hasAnyProfileRecords(claim.payload, holder.id),
  )
}
