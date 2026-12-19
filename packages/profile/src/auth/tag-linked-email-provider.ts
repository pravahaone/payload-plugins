import type { BasePayload } from 'payload'

import { getEmailOwner, updateEmailRows } from '../account/user-emails'
import { isKeptPrivate } from '../lib/private-address'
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

/**
 * Returns the address an account's id token names, if it names one, and
 * whether the member keeps it private, which only Apple's token can say.
 */
const getNamedAddress = (
  account: LinkedAccount,
): undefined | { email: string; isPrivateRelay: boolean } => {
  const claims = account.idToken
    ? decodeUnverifiedClaims(account.idToken)
    : undefined
  const email = claims?.email
  if (typeof email !== 'string' || !email) return undefined
  return {
    email,
    isPrivateRelay:
      account.providerId === 'apple' &&
      isKeptPrivate(claims?.is_private_email, email),
  }
}

/**
 * Tags, on an account's create and update (so on every sign-in), the
 * `users.emails` row of the address the id token names with the provider and
 * the `accounts` row that last proved it, which the account page's badge and
 * the connected-accounts card read, and with whether the member keeps the
 * address private. A failure is logged and never blocks the sign-in.
 */
export const tagLinkedEmailProvider = async (
  account: LinkedAccount,
  payload: BasePayload,
): Promise<void> => {
  const providerId = account.providerId
  if (!providerId || !isTaggableProvider(providerId)) return
  if (!account.id || !account.userId || !account.idToken) return

  const named = getNamedAddress(account)
  if (!named) return
  const { email, isPrivateRelay } = named

  try {
    const found = await getEmailOwner({ address: email, payload })
    if (!found) return

    const { owner, row } = found

    if (String(owner.id) !== String(account.userId)) return

    if (
      row.provider === providerId &&
      row.linkedAccountId === account.id &&
      Boolean(row.isPrivateRelay) === isPrivateRelay
    ) {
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
                isPrivateRelay,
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
 * last proved, with the mark of a private address, and leaves a row a later
 * account of the provider has tagged again.
 */
export const untagLinkedEmailProvider = async (
  account: LinkedAccount,
  payload: BasePayload,
): Promise<void> => {
  const providerId = account.providerId
  if (!providerId || !isTaggableProvider(providerId)) return
  if (!account.id || !account.userId || !account.idToken) return

  const email = getNamedAddress(account)?.email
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
            ? {
                ...candidate,
                provider: null,
                linkedAccountId: null,
                isPrivateRelay: false,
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
        "Could not clear a users.emails row's linked-provider tag on " +
        'disconnect. The disconnect itself still succeeded.',
    })
  }
}
