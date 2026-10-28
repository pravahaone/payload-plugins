import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
} from 'payload'

import {
  armRevertToken,
  sendEmailChangeRevertNotice,
} from '../../account/email-change-revert'
import { isTombstoneAddress } from '../../account/tombstones'
import type { UserEmailRow } from '../../account/user-emails'
import type { User } from '../../types'

type RevertNotice = {
  newEmail: string
  previousAddress: string
  token: string
}

/**
 * Keeps `users.emails` in step with `users.email`, the pointer to its primary
 * row, inside the same write, so a failure fails that write. A Payload hook,
 * not a Better Auth one, so no entry point misses it. A row is written only
 * once `emailVerified` is true, and never for a `*.invalid` tombstone. When any
 * address replaces a verified primary, a new one or a secondary promoted, the
 * outgoing row gets a revert token, unless `req.context.skipEmailChangeNotice`
 * says the write is itself a revert. A write that moves the `isPrimary` flags
 * itself sets none. The claim guards have run before this; the unique index on
 * `address` backs them.
 */
export const mirrorPrimaryEmail: CollectionBeforeChangeHook<User> = async ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const email =
    typeof data.email === 'string'
      ? data.email
      : typeof originalDoc?.email === 'string'
        ? originalDoc.email
        : undefined

  const emailVerified =
    typeof data.emailVerified === 'boolean'
      ? data.emailVerified
      : Boolean(originalDoc?.emailVerified)

  if (!email || !emailVerified || isTombstoneAddress(email)) {
    return data
  }

  const rows: UserEmailRow[] = Array.isArray(data.emails)
    ? data.emails
    : Array.isArray(originalDoc?.emails)
      ? originalDoc.emails
      : []

  const previousEmail =
    typeof originalDoc?.email === 'string' ? originalDoc.email : undefined

  const isGenuineIdentityChange =
    operation === 'update' &&
    previousEmail !== undefined &&
    previousEmail !== email &&
    originalDoc?.emailVerified === true &&
    !req.context?.skipEmailChangeNotice

  const isNewAddress = !rows.some((row) => row.address === email)

  let changed = isNewAddress
  let notice: RevertNotice | undefined

  const next: UserEmailRow[] = rows.map((row) => {
    const shouldBePrimary = row.address === email

    if (Boolean(row.isPrimary) === shouldBePrimary) return row

    changed = true

    const demoted = { ...row, isPrimary: shouldBePrimary }

    if (
      !shouldBePrimary &&
      isGenuineIdentityChange &&
      row.address === previousEmail
    ) {
      const token = armRevertToken(demoted)
      notice = { newEmail: email, previousAddress: row.address, token }
    }

    return demoted
  })

  if (isNewAddress) {
    next.push({ address: email, isPrimary: true })
  }

  if (changed) {
    data.emails = next
  }

  if (notice) {
    req.context.emailChangeRevertNotice = notice
  }

  return data
}

/**
 * Emails the revert notice once the write that set its token has committed.
 * A failure is logged and never undoes the email change.
 */
export const sendPendingEmailChangeNotice: CollectionAfterChangeHook<
  User
> = async ({ doc, req }) => {
  const notice = req.context?.emailChangeRevertNotice as
    | RevertNotice
    | undefined

  if (!notice) return doc

  delete req.context.emailChangeRevertNotice

  try {
    await sendEmailChangeRevertNotice({
      ...notice,
      payload: req.payload,
      req,
    })
  } catch (error) {
    req.payload.logger.error(
      { err: error },
      'Failed to send the email-change revert notice',
    )
  }

  return doc
}
