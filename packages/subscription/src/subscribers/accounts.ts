import type { Payload, PayloadRequest, Where } from 'payload'

import { idOf } from '@pravahaone/shared'
import { defaultLocaleOf, isSiteLocale } from '@pravahaone/shared/payload'

import { subscriptionOptions } from '../options'
import type { Subscriber, User } from '../types'

/** What the module reads of an account: the stamps that stop mail, and its language. */
export type Account = Pick<
  User,
  | 'deletedAt'
  | 'email'
  | 'id'
  | 'memorializedAt'
  | 'minorRestrictedAt'
  | 'preferredLocale'
>

/** A row as the account lookup reads it. */
type Row = Pick<Subscriber, 'account' | 'email'>

/**
 * The accounts that speak for subscriber rows, in one read for a page of
 * them: the one each row is linked to, and the one at its address, which
 * may be the same, closed ones included. The stamps are profile's and the
 * trash Payload's, read where the site has them.
 */
export const findAccounts = async (
  payload: Payload,
  rows: readonly Row[],
  req?: PayloadRequest,
): Promise<Account[]> => {
  const ids = rows.flatMap((row) => (row.account ? [idOf(row.account)] : []))
  const emails = rows.flatMap((row) =>
    row.email ? [row.email.toLowerCase()] : [],
  )
  const or: Where[] = [
    ...(ids.length > 0 ? [{ id: { in: ids } }] : []),
    ...(emails.length > 0 ? [{ email: { in: emails } }] : []),
  ]
  if (or.length === 0) return []
  const { docs } = await payload.find({
    collection: subscriptionOptions(payload).slugs.users,
    depth: 0,
    limit: ids.length + emails.length,
    overrideAccess: true,
    pagination: false,
    req,
    select: {
      deletedAt: true,
      email: true,
      memorializedAt: true,
      minorRestrictedAt: true,
      preferredLocale: true,
    },
    trash: true,
    where: { or },
  })
  return docs as unknown as Account[]
}

/** Returns the accounts of one subscriber among a page's, the linked first. */
export const accountsFor = (
  accounts: readonly Account[],
  row: Row,
): Account[] => {
  const linked = row.account ? String(idOf(row.account)) : null
  const address = row.email?.toLowerCase()
  return [
    ...accounts.filter((account) => String(account.id) === linked),
    ...accounts.filter(
      (account) =>
        String(account.id) !== linked &&
        account.email?.toLowerCase() === address,
    ),
  ]
}

/**
 * Whether an account stops mail to its address: memorialized, restricted
 * as a minor's, or closed (in the trash, where a restore brings its mail
 * back). A form never subscribes such an address and a send skips it.
 */
export const stopsMail = (account: Partial<Account>): boolean =>
  Boolean(
    account.deletedAt || account.memorializedAt || account.minorRestrictedAt,
  )

/** The first of `candidates` that is one of the site's languages, else its default. */
export const mailLocale = (
  payload: Payload,
  ...candidates: readonly unknown[]
): string =>
  candidates.find((locale): locale is string =>
    isSiteLocale(payload, locale),
  ) ?? defaultLocaleOf(payload)
