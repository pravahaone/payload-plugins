import type { CollectionBeforeChangeHook, PayloadRequest, Where } from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { suppressAddress, unsubscribeAllForAddress } from '../lib/suppress'
import { ISSUES_SLUG, SUBSCRIBERS_SLUG } from '../slugs'
import { flattenTag } from '../subscribers/confirmation-request'
import type { Subscriber, User } from '../types'

/**
 * Stops or moves an account's mail when the account is erased, memorialized
 * or changes its address. A `beforeChange` hook on the app's auth collection,
 * so it runs in the same write, reads the address before an erasure removes
 * it, and a failure here fails the account's write too. A validation changes
 * nothing.
 *
 * - Erased: each address is suppressed and its subscribers deleted; the
 *   suppression outlives them. The account's id and addresses are removed
 *   from the `except` list of every issue.
 * - Memorialized: every subscription is unsubscribed and each address
 *   suppressed, two separate controls, so that one mistake never mails a
 *   bereaved family.
 * - A new address: the account's subscriber at the old address moves to it;
 *   where a subscriber already has the new address, the account's
 *   subscriptions are merged into it.
 *
 * A closed account needs nothing here: a send skips an account in the trash.
 * Reads `erasedAt` and `memorializedAt`, the profile plugin's fields.
 */
export const suppressMailOnAccountChange: CollectionBeforeChangeHook<
  User & { erasedAt?: null | string }
> = async ({ data, operation, originalDoc, req }) => {
  if (operation === 'validate' || !originalDoc) return data
  const { payload } = req
  const email = typeof originalDoc.email === 'string' ? originalDoc.email : ''
  if (!email || email.endsWith('@deleted.invalid')) return data
  const account = originalDoc.id
  // Every address the account holds, the primary one first.
  const addresses = [
    ...new Set(
      [
        email,
        ...(
          (originalDoc as { emails?: { address?: null | string }[] }).emails ??
          []
        ).map((row) => row.address ?? ''),
      ]
        .map((address) => address.trim().toLowerCase())
        .filter(Boolean),
    ),
  ]
  const ofAccount: Where = {
    or: [{ email: { in: addresses } }, { account: { equals: account } }],
  }

  if (data.erasedAt && !originalDoc.erasedAt) {
    for (const address of addresses) {
      await suppressAddress({
        email: address,
        note: 'Erased under GDPR Article 17 - do not re-add from any import.',
        payload,
        reason: 'erased',
        req,
      })
    }
    throwOnBulkErrors(
      await payload.delete({
        collection: SUBSCRIBERS_SLUG,
        overrideAccess: true,
        req,
        where: ofAccount,
      }),
    )
    await clearFromExcept({ account: String(account), emails: addresses, req })
    // For the erasure's log entry, which names only what was done.
    ;((req.context.erasedAlso ??= []) as string[]).push(
      'the address suppressed so no import adds it again, its mailing-list rows deleted, and the account and address removed from the lists of people past sends left out',
    )
    return data
  }

  if (data.memorializedAt && !originalDoc.memorializedAt) {
    for (const address of addresses) {
      await unsubscribeAllForAddress({ account, email: address, payload, req })
      await suppressAddress({
        email: address,
        note: 'Account memorialized - do not mail, and do not re-add from any import.',
        payload,
        reason: 'manual',
        req,
      })
    }
  }

  const moved =
    typeof data.email === 'string' ? data.email.trim().toLowerCase() : ''
  // A closed account's placeholder address is no address to move mail to.
  if (
    moved &&
    moved !== email.toLowerCase() &&
    !moved.endsWith('@deleted.invalid')
  ) {
    const own: Where = {
      and: [
        { account: { equals: account } },
        { email: { equals: email.toLowerCase() } },
      ],
    }
    const holder = (await payload.findOne({
      collection: SUBSCRIBERS_SLUG,
      depth: 0,
      overrideAccess: true,
      req,
      where: { email: { equals: moved } },
    })) as null | Subscriber
    if (!holder) {
      throwOnBulkErrors(
        await payload.update({
          collection: SUBSCRIBERS_SLUG,
          data: { email: moved },
          depth: 0,
          overrideAccess: true,
          req,
          where: own,
        }),
      )
      return data
    }
    // A subscriber already has the new address: the account's
    // subscriptions are merged into it, each with its own consent record, so
    // one subscriber mails the person and the account page manages it.
    const { docs } = await payload.find({
      collection: SUBSCRIBERS_SLUG,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      where: own,
    })
    if (docs.length === 0) return data
    const held = (holder.subscriptions ?? []).map(flattenTag)
    const carried = (docs as Subscriber[])
      .flatMap((row) => row.subscriptions ?? [])
      .map(({ id: _id, ...row }) => flattenTag(row))
      .filter(
        (row) => !held.some((each) => String(each.tag) === String(row.tag)),
      )
    await payload.update({
      collection: SUBSCRIBERS_SLUG,
      data: { account, subscriptions: [...held, ...carried] },
      depth: 0,
      id: holder.id,
      overrideAccess: true,
      req,
    })
    throwOnBulkErrors(
      await payload.delete({
        collection: SUBSCRIBERS_SLUG,
        overrideAccess: true,
        req,
        where: own,
      }),
    )
  }

  return data
}

type Except = { accounts?: string[]; emails?: string[] }

/** Removes an account and its addresses from every issue's `except` list. */
const clearFromExcept = async ({
  account,
  emails,
  req,
}: {
  account: string
  emails: string[]
  req: PayloadRequest
}): Promise<void> => {
  const lower = new Set(emails.filter(Boolean).map((e) => e.toLowerCase()))
  // Reads every issue that has an `except` list, in one query.
  const issues = await req.payload.find({
    collection: ISSUES_SLUG,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { except: true },
    where: { except: { exists: true } },
  })
  for (const issue of issues.docs) {
    const except = issue.except as Except | null | undefined
    if (!except) continue
    const accounts = (except.accounts ?? []).filter((id) => id !== account)
    const kept = (except.emails ?? []).filter((e) => !lower.has(e))
    if (
      accounts.length === (except.accounts ?? []).length &&
      kept.length === (except.emails ?? []).length
    )
      continue
    await req.payload.update({
      collection: ISSUES_SLUG,
      data: { except: { accounts, emails: kept } },
      depth: 0,
      id: issue.id,
      overrideAccess: true,
      req,
    })
  }
}
