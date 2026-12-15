import type { BasePayload } from 'payload'

import { getEmailOwner, updateEmailRows } from '../account/user-emails'
import { decodeUnverifiedClaims } from './token-claims'

/** An `accounts` row as Better Auth's hooks pass it. */
type LinkedAccount = {
  id?: null | string
  idToken?: null | string
  providerId?: null | string
  userId?: null | string
}

/** The providers whose id token names a verified address to badge. */
const TAGGABLE_PROVIDERS = ['apple', 'google'] as const
type TaggableProvider = (typeof TAGGABLE_PROVIDERS)[number]

const isTaggableProvider = (value: string): value is TaggableProvider =>
  TAGGABLE_PROVIDERS.some((provider) => provider === value)

/** Returns the address an account's id token names, if it names one. */
const getEmail = (account: LinkedAccount): string | undefined => {
  const email = account.idToken
    ? decodeUnverifiedClaims(account.idToken)?.email
    : undefined
  return typeof email === 'string' && email ? email : undefined
}

/**
 * Tags, on an account's create and update (so on every sign-in), the
 * `users.emails` row of the address the id token names with the provider and
 * the `accounts` row that last proved it, which the account page's badge and
 * the connected-accounts card read. A failure is logged and never blocks the
 * sign-in.
 */
export const tagLinkedEmailProvider = async (
  account: LinkedAccount,
  payload: BasePayload,
): Promise<void> => {
  const providerId = account.providerId
  if (!providerId || !isTaggableProvider(providerId)) return
  if (!account.id || !account.userId || !account.idToken) return

  const email = getEmail(account)
  if (!email) return

  try {
    const found = await getEmailOwner({ address: email, payload })
    if (!found) return

    const { owner, row } = found

    if (String(owner.id) !== String(account.userId)) return

    if (row.provider === providerId && row.linkedAccountId === account.id) {
      return
    }

    await updateEmailRows({
      mutate: (rows) =>
        rows.map((candidate) =>
          candidate.address === row.address
            ? {
                ...candidate,
                provider: providerId,
                linkedAccountId: account.id,
              }
            : candidate,
        ),
      payload,
      userId: owner.id,
    })
  } catch (error) {
    payload.logger.warn({
      err: error,
      msg:
        'Could not tag a users.emails row with its linked provider. The ' +
        'account link/sign-in itself still succeeded.',
    })
  }
}

/**
 * Clears, on an account's delete, the tag of the row the disconnected account
 * last proved, and leaves one a later account of the provider has re-tagged.
 */
export const untagLinkedEmailProvider = async (
  account: LinkedAccount,
  payload: BasePayload,
): Promise<void> => {
  const providerId = account.providerId
  if (!providerId || !isTaggableProvider(providerId)) return
  if (!account.id || !account.userId || !account.idToken) return

  const email = getEmail(account)
  if (!email) return

  try {
    const found = await getEmailOwner({ address: email, payload })
    if (!found) return

    const { owner, row } = found

    if (String(owner.id) !== String(account.userId)) return

    if (row.linkedAccountId !== account.id) return

    await updateEmailRows({
      mutate: (rows) =>
        rows.map((candidate) =>
          candidate.address === row.address
            ? { ...candidate, provider: null, linkedAccountId: null }
            : candidate,
        ),
      payload,
      userId: owner.id,
    })
  } catch (error) {
    payload.logger.warn({
      err: error,
      msg:
        "Could not clear a users.emails row's linked-provider tag on " +
        'disconnect. The disconnect itself still succeeded.',
    })
  }
}
