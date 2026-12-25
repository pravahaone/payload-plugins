import { parsePhoneNumberFromString } from 'libphonenumber-js'

import {
  isolateObjectProperty,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { normalizePhoneNumber as toE164 } from '@pravahaone/payload-fields/phone'
import { withTransaction } from '@pravahaone/shared/payload'

import { getProfileOptions, type ProfileOptionsSource } from '../options'
import type { User } from '../types'
import { lockAccounts } from './lock-accounts'

/** One row of `users.phones`; a verified number no other profile may hold. */
export type PhoneRow = NonNullable<User['phones']>[number]

/**
 * Returns whether the app texts `number`, an E.164 one: its country is in
 * `sms.countries`.
 */
export const canTextNumber = (
  number: string,
  source: ProfileOptionsSource,
): boolean => {
  const country = parsePhoneNumberFromString(number)?.country
  return Boolean(
    country && getProfileOptions(source).sms.countries.includes(country),
  )
}

/**
 * Returns `value` as an E.164 number read in `site.defaultCountry`, or
 * undefined when it does not parse. It is the phone field's own parse,
 * shared because `setPhoneVerification` runs earlier (`beforeValidate`) and
 * the two must agree, or a number resubmitted as typed would count as
 * changed.
 */
export const normalizePhoneNumber = (
  value: string,
  source: ProfileOptionsSource,
): string | undefined =>
  toE164(value, getProfileOptions(source).site.defaultCountry)

/**
 * Returns the profile holding `number` in its `phones`, trashed or not, since a
 * closed account's verified number stays held for its recovery window, plus the
 * matching row, or undefined: the one that verified it where one has, else any.
 * A number is unique only once verified (`verifyPhoneEndpoint`), so an
 * unverified copy may sit on several profiles.
 */
export const getPhoneOwner = async ({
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

/**
 * Returns whether the account's row for `number`, an E.164 one, is verified
 * and holds the member's consent to texts (`phones.smsConsent`). Verified,
 * since anyone can type a number and tick the box: only a code proves the
 * number theirs. It reads the stored row only: an app that never set
 * `sms.consent` holds no consent. A closed or memorialized account gives
 * none, whatever its rows hold.
 */
export const hasSmsConsent = (
  user: Partial<Pick<User, 'deletedAt' | 'memorializedAt'>> &
    Pick<User, 'phones'>,
  number: string,
): boolean =>
  !user.deletedAt &&
  !user.memorializedAt &&
  Boolean(
    user.phones?.some(
      (row) =>
        row.number === number &&
        row.verified === true &&
        row.smsConsent?.agreed === true,
    ),
  )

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
 * Rewrites one profile's `phones` in one `users` update, with the
 * `phoneVerificationWrite` context flag set so `setPhoneVerification` lets
 * the verification fields through: call it only once a code was verified, or
 * to promote a verified row. As `updateEmailRows` does, it locks the row
 * before reading the list, in the caller's transaction or its own, so two
 * writes to one account's numbers wait for each other. Returning the same
 * array (or `undefined`) from `mutate` skips the write.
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
