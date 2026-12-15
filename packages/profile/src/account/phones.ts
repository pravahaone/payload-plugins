import { parsePhoneNumberFromString } from 'libphonenumber-js'

import {
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { normalizePhoneNumber as toE164 } from '@pravahaone/payload-fields/phone'
import { withTransaction } from '@pravahaone/shared/payload'

import { profileOptions, type ProfileOptionsSource } from '../options'
import type { User } from '../types'
import { lockAccounts } from './lock-accounts'

/**
 * Helpers for `users.phones`, the member-written phone list that also
 * carries the verified-number registry: a row with `verified: true` is a
 * claim no other profile may hold, and the row that is
 * `isPrimary && verified` is mirrored onto Better Auth's `users.phoneNumber`.
 *
 * Same two access patterns as `user-emails.ts`, same `trash: true` rule (a
 * closed account's verified number stays claimed for the recovery window),
 * same read-modify-write for a row update (Payload arrays have no row-level
 * patch). The one difference: `updatePhoneRows` sets
 * `req.context.phoneVerificationWrite`, which is what lets a write past
 * `guardPhoneRows`; every caller is system code that has already consumed an
 * OTP or is promoting an already-verified row.
 */

export type PhoneRow = NonNullable<User['phones']>[number]

/** Whether the site texts `number`, an E.164 one: its country is in `sms.countries`. */
export const textsReach = (
  number: string,
  source: ProfileOptionsSource,
): boolean => {
  const country = parsePhoneNumberFromString(number)?.country
  return Boolean(
    country && profileOptions(source).sms.countries.includes(country),
  )
}

/**
 * E.164, or undefined when the input does not parse, against the site's
 * default country: the parse the phone field's `beforeChange` hook runs,
 * shared because `guardPhoneRows` needs it earlier (collection
 * `beforeValidate` runs before any field `beforeChange`), and the two must
 * agree or the guard would call every un-normalized resubmission a
 * "changed number".
 */
export const normalizePhoneNumber = (
  value: string,
  source: ProfileOptionsSource,
): string | undefined =>
  toE164(value, profileOptions(source).site.defaultCountry)

/**
 * The profile holding `number` in its `phones`, trashed or not, plus the
 * matching row, or undefined: the one that verified it where one has, else
 * any. A number is unique only once verified (`verifyPhoneEndpoint`), so an
 * unverified copy may sit on several profiles.
 */
export const findPhoneOwner = async ({
  number,
  payload,
  req,
}: {
  number: string
  payload: Payload
  req?: PayloadRequest
}): Promise<{ owner: User; row: PhoneRow } | undefined> => {
  const normalized = normalizePhoneNumber(number, payload)

  if (!normalized) return undefined

  const { docs } = await payload.find({
    collection: 'users',
    where: { 'phones.number': { equals: normalized } },
    depth: 0,
    limit: 0,
    pagination: false,
    trash: true,
    overrideAccess: true,
    req,
  })

  const held = (docs as User[]).flatMap((owner) =>
    (owner.phones ?? [])
      .filter((candidate) => candidate.number === normalized)
      .map((row) => ({ owner, row })),
  )

  return held.find(({ row }) => row.verified) ?? held[0]
}

export const listPhoneRows = async ({
  payload,
  req,
  userId,
}: {
  payload: Payload
  req?: PayloadRequest
  userId: number | string
}): Promise<PhoneRow[]> => {
  const owner = (await payload.findOne({
    collection: 'users',
    where: { id: { equals: userId } },
    depth: 0,
    trash: true,
    overrideAccess: true,
    req,
    select: { phones: true },
  })) as null | User

  return owner?.phones ?? []
}

/**
 * Read-modify-write of one profile's `phones`, in one `users` update, with
 * the `phoneVerificationWrite` context flag set so `guardPhoneRows` lets
 * the verification fields through. As `updateEmailRows` does, the row is
 * taken before the list is read, in the caller's transaction or one of its
 * own, so two writes to one account's numbers wait for each other instead
 * of one undoing the other. Returning the same array reference (or
 * `undefined`) from `mutate` skips the write.
 */
export const updatePhoneRows = async ({
  extra,
  mutate,
  payload,
  req,
  userId,
}: {
  extra?: Record<string, unknown>
  mutate: (rows: PhoneRow[]) => PhoneRow[] | undefined
  payload: Payload
  req: PayloadRequest
  userId: number | string
}): Promise<PhoneRow[]> =>
  withTransaction(req, async () => {
    await lockAccounts(req, [userId])
    const current = await listPhoneRows({ payload, req, userId })
    const next = mutate(current)

    if (next === undefined || (next === current && !extra)) return current

    const data: Record<string, unknown> = { ...(extra ?? {}) }
    if (next !== current) data.phones = next

    // The flag rides on a request of its own: a nested write replaces the
    // context, so one set on the caller's would outlive this write.
    const flagged = isolateObjectProperty(req, 'context')
    flagged.context = { ...req.context, phoneVerificationWrite: true }
    await payload.update({
      collection: 'users',
      id: userId,
      data,
      depth: 0,
      trash: true,
      overrideAccess: true,
      req: flagged,
    })

    return next
  })
