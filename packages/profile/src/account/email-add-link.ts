import type {
  BasePayload,
  DataFromCollectionSlug,
  PayloadRequest,
} from 'payload'

import { idOf } from '@pravahaone/shared'

import { sendAuthMessage } from '../auth/auth-mail'
import { emailLocaleFor } from '../email/context'
import type { User } from '../types'

/*
 * Mail for `requestAddEmailEndpoint`, which owns the `pending-email-links`
 * row and its token: core's `createToken`, stored apart from the newsletter
 * and revert links so each leaks with its own blast radius, and valid for
 * core's confirmation window.
 */

/**
 * Mails the new address, never the account's others: only whoever reads that
 * inbox may claim it. A failed send throws; the endpoint logs it.
 */
export const sendAddEmailLink = async ({
  address,
  payload,
  preferred,
  requester,
  token,
}: {
  address: string
  payload: BasePayload
  /**
   * The asking account's language: the address is new, its owner is not,
   * and a link in another language loses its token when the page moves
   * to theirs.
   */
  preferred?: unknown
  /** Who asked, as `requesterOf` words it: the reader may be a stranger. */
  requester: string
  token: string
}): Promise<void> => {
  const locale = emailLocaleFor(payload, { preferred })
  const url = `${payload.config.serverURL}/${locale}/account/add-email?token=${encodeURIComponent(token)}`

  await sendAuthMessage(payload, {
    email: address,
    kind: 'addEmail',
    locale,
    url,
    values: { email: address, requester },
  })
}

/**
 * The account that asked, for a reader who may not be its owner: its primary
 * address with only the first letter and the domain showing. Never its name,
 * which is text the asker chose, sent in the site's name to an address the
 * asker chose.
 */
export const requesterOf = (account: { email?: null | string }): string => {
  const [mailbox = '', domain = ''] = (account.email ?? '').split('@')
  return `${mailbox.slice(0, 1)}•••@${domain}`
}

/**
 * The pending link a token redeems and the account that asked for it, while
 * the link is live; undefined for an unknown or expired token, and for an
 * account that is closed, memorialized or erased, which nobody is in a
 * position to have asked for.
 */
export const findLiveAddEmailLink = async (
  req: PayloadRequest,
  token: string,
): Promise<
  | undefined
  | { owner: User; pending: DataFromCollectionSlug<'pending-email-links'> }
> => {
  const { payload } = req

  const found = await payload.find({
    collection: 'pending-email-links',
    where: { token: { equals: token } },
    depth: 0,
    limit: 1,
    pagination: false,
    overrideAccess: true,
    req,
  })

  const pending = found.docs[0]

  if (!pending) return undefined

  // The link carries only the token, so an expired one is indistinguishable
  // from a valid one until looked up.
  const expiresAt = pending.tokenExpiresAt
    ? new Date(pending.tokenExpiresAt).getTime()
    : 0

  if (!expiresAt || expiresAt < Date.now()) return undefined

  // `trash: true`, to find a closed account and refuse it.
  const owner = (await payload.findByID({
    collection: 'users',
    id: idOf(pending.owner),
    depth: 0,
    trash: true,
    overrideAccess: true,
    req,
  })) as undefined | User

  if (!owner || owner.deletedAt || owner.memorializedAt || owner.erasedAt) {
    return undefined
  }

  return { owner, pending }
}
