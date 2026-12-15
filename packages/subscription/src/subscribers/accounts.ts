import type { Payload, PayloadRequest, Where } from 'payload'

import { getId } from '@pravahaone/shared'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { getSubscriptionOptions } from '../options'
import type { Subscriber, User } from '../types'

/**
 * What the plugin reads of an account: the dates that stop mail, its
 * language, and its verified addresses where the app keeps them.
 */
export type Account = Pick<
  User,
  | 'deletedAt'
  | 'email'
  | 'id'
  | 'memorializedAt'
  | 'minorRestrictedAt'
  | 'preferredLocale'
> & { emails?: { address?: null | string }[] | null }

/** A subscriber as the account lookup reads it. */
type Row = Pick<Subscriber, 'account' | 'email'>

/**
 * Returns whether the app's auth collection keeps every verified address in
 * an `emails` array, as the profile plugin's does.
 */
const keepsAddresses = (payload: Payload, users: string): boolean =>
  Boolean(
    payload.collections[users as 'users']?.config.flattenedFields.some(
      (field) => field.name === 'emails' && field.type === 'array',
    ),
  )

/**
 * Returns the accounts of a page of subscribers, in one read: the one each is
 * linked to, and any that holds its address as its own or, where the app
 * keeps them, as one of its verified addresses, closed ones included. Reads
 * the profile plugin's dates and Payload's trash where the app has them.
 */
export const getSubscriberAccounts = async (
  payload: Payload,
  rows: readonly Row[],
  req?: PayloadRequest,
): Promise<Account[]> => {
  const users = getSubscriptionOptions(payload).slugMap.users
  const everyAddress = keepsAddresses(payload, users)
  const ids = rows.flatMap((row) => (row.account ? [getId(row.account)] : []))
  const emails = rows.flatMap((row) =>
    row.email ? [row.email.toLowerCase()] : [],
  )
  const or: Where[] = [
    ...(ids.length > 0 ? [{ id: { in: ids } }] : []),
    ...(emails.length > 0 ? [{ email: { in: emails } }] : []),
    ...(emails.length > 0 && everyAddress
      ? [{ 'emails.address': { in: emails } }]
      : []),
  ]
  if (or.length === 0) return []
  const { docs } = await payload.find({
    collection: users,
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
      ...(everyAddress ? { emails: true } : {}),
    },
    trash: true,
    where: { or },
  })
  return docs as unknown as Account[]
}

/** Returns the accounts of one subscriber among a page's, the linked first. */
export const getRowAccounts = (
  accounts: readonly Account[],
  row: Row,
): Account[] => {
  const linked = row.account ? String(getId(row.account)) : null
  const address = row.email?.toLowerCase()
  return [
    ...accounts.filter((account) => String(account.id) === linked),
    ...accounts.filter(
      (account) =>
        String(account.id) !== linked &&
        (account.email?.toLowerCase() === address ||
          Boolean(
            account.emails?.some(
              (row) => row.address?.toLowerCase() === address,
            ),
          )),
    ),
  ]
}

/**
 * Returns whether an account stops mail to its address: memorialized,
 * restricted as a minor's, or closed (in the trash, where a restore brings
 * its mail back). A form never subscribes such an address and a send skips it.
 */
export const isMailStopped = (account: Partial<Account>): boolean =>
  Boolean(
    account.deletedAt || account.memorializedAt || account.minorRestrictedAt,
  )

/**
 * Returns whether the signed-in account has proven it reads its address: the
 * profile plugin's `emailVerified`, or Payload's own `_verified` where the
 * auth collection has `auth.verify`. In an app that verifies neither, an
 * account is never linked to a subscriber by its address.
 */
export const hasVerifiedAddress = (user: {
  _verified?: boolean | null
  emailVerified?: boolean | null
}): boolean => user.emailVerified === true || user._verified === true

/**
 * Returns the first of `candidates` that is one of the app's languages, else
 * the default language.
 */
export const resolveMailLocale = (
  payload: Payload,
  ...candidates: readonly unknown[]
): string =>
  candidates.find((locale): locale is string =>
    isSiteLocale(payload, locale),
  ) ?? getDefaultLocale(payload)
