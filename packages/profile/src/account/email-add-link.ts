import type {
  BasePayload,
  DataFromCollectionSlug,
  PayloadRequest,
} from 'payload'

import { getId } from '@pravahaone/shared'
import { hashToken } from '@pravahaone/shared/payload'

import { sendAuthMessage } from '../auth/auth-mail'
import { resolveEmailLocale } from '../email/email-locale'
import { getSiteOrigin } from '../lib/site-origin'
import type { User } from '../types'

/**
 * Emails the link to the new address, never to the account's others: only
 * whoever reads that inbox may claim it. Throws when the send fails; the
 * endpoint logs it.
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
  /** The asker, masked (`getMaskedRequester`): the reader may be a stranger. */
  requester: string
  token: string
}): Promise<void> => {
  const locale = resolveEmailLocale(payload, { preferred })
  const url = `${getSiteOrigin(payload)}/${locale}/account/add-email?token=${encodeURIComponent(token)}`

  await sendAuthMessage(payload, {
    email: address,
    kind: 'addEmail',
    locale,
    url,
    values: { email: address, requester },
  })
}

/**
 * Returns the asking account's primary address with only the first letter
 * and the domain showing, for a reader who may not be its owner. Never its
 * name, which is text the asker chose, sent in the app's name to an address
 * the asker chose.
 */
export const getMaskedRequester = (account: {
  email?: null | string
}): string => {
  const [mailbox = '', domain = ''] = (account.email ?? '').split('@')
  return `${mailbox.slice(0, 1)}•••@${domain}`
}

/**
 * Returns the pending link a token redeems and the account that asked for it,
 * while the link is live; undefined for an unknown or expired token, and for an
 * account that is closed, memorialized or erased, which nobody is in a position
 * to have asked for.
 */
export const getLiveAddEmailLink = async (
  req: PayloadRequest,
  token: string,
): Promise<
  | undefined
  | { owner: User; pending: DataFromCollectionSlug<'pending-email-links'> }
> => {
  const { payload } = req

  const pending = await payload.findOne({
    collection: 'pending-email-links',
    where: { tokenHash: { equals: hashToken(token) } },
    depth: 0,
    overrideAccess: true,
    req,
  })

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
    id: getId(pending.owner),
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
