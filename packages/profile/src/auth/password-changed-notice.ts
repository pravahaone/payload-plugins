import type {
  CollectionAfterChangeHook,
  CollectionBeforeChangeHook,
  TypeWithID,
} from 'payload'

import { getId } from '@pravahaone/shared'

import { resolveEmailLocale } from '../email/email-locale'
import { getSiteOrigin } from '../lib/site-origin'
import { sendAuthMessage } from './auth-mail'

/** Where a password write leaves the account owner's id for the mail. */
const PENDING = 'passwordChangedNotice'

/** Better Auth's provider id for a password ("credential") account. */
const PASSWORD_PROVIDER = 'credential'

/** A Better Auth account row, as far as these hooks read it. */
type Account = TypeWithID & {
  password?: null | string
  providerId?: null | string
  user?: null | number | string | { id: number | string }
}

/**
 * Marks a write that replaces the password of an existing password account,
 * for `sendPasswordChangedNotice` to mail once the write has gone through.
 *
 * Every way Better Auth changes a password (the reset link, the Security
 * tab's change-password card, and any path a plugin adds) ends in one
 * update of the account row that carries the new hash, made through the
 * adapter as a Payload update; so this, on the collection, is the one place
 * that sees them all, where a Better Auth callback would see only the reset
 * (`onPasswordReset`). A password added to an account that had none creates
 * a row instead, and is not a change.
 */
export const setPasswordChangedFlag: CollectionBeforeChangeHook<Account> = ({
  data,
  operation,
  originalDoc,
  req,
}) => {
  const account = originalDoc
  if (
    operation === 'update' &&
    typeof data?.password === 'string' &&
    data.password !== '' &&
    account?.providerId === PASSWORD_PROVIDER &&
    account.user
  ) {
    req.context[PENDING] = getId(account.user)
  }
  return data
}

/**
 * Tells the account's owner that its password was changed, at the primary
 * address, in their language, with a way back in if it was not them: the
 * reset screen. The mail is queued with the write and sent once it has
 * committed, so a change rolled back tells nobody. Best-effort: a failure
 * is logged and never undoes the change.
 */
export const sendPasswordChangedNotice: CollectionAfterChangeHook<
  Account
> = async ({ doc, req }) => {
  const userId = req.context?.[PENDING] as number | string | undefined
  if (userId === undefined) return doc
  delete req.context[PENDING]

  try {
    const user = (await req.payload.findByID({
      collection: 'users',
      depth: 0,
      id: userId,
      overrideAccess: true,
      select: { email: true, preferredLocale: true },
    })) as { email?: null | string; preferredLocale?: null | string }
    if (!user?.email) return doc

    const locale = resolveEmailLocale(req.payload, {
      preferred: user.preferredLocale,
    })
    await sendAuthMessage(
      req.payload,
      {
        email: user.email,
        kind: 'passwordChanged',
        locale,
        url: `${getSiteOrigin(req.payload)}/${locale}/login/forgot-password`,
      },
      { req },
    )
  } catch (error) {
    req.payload.logger.error(
      { err: error },
      'Failed to send the password-changed notice',
    )
  }

  return doc
}
