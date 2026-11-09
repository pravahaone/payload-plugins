import type { CollectionBeforeChangeHook, Where } from 'payload'

import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { suppressAddress, unsubscribeAllForAddress } from '../lib/suppress'
import { SUBSCRIBERS_SLUG } from '../slugs'
import type { User } from '../types'

/**
 * What an account's life does to its mail. A `beforeChange` hook on the
 * site's users rather than code inside profile's endpoints: it runs in the
 * same write, sees the address before an erasure scrubs it, and a write
 * here that fails aborts the account's instead of trailing it. A
 * validation, which saves nothing, changes nothing.
 *
 * - Erased: the address is suppressed and its subscriber rows deleted; the
 *   suppression is the record that outlives them.
 * - Memorialized: mail stops two independent ways on purpose, every
 *   subscription unsubscribed and the address suppressed: the one case
 *   where getting it wrong mails a bereaved family deserves two controls
 *   that both have to fail.
 * - A new address: the account's row at the old one follows it, unless a
 *   row already holds the new one. A closed account's mail stops at the
 *   send, which skips an account in the trash.
 *
 * `erasedAt` and `memorializedAt` are profile's, on a platform's users.
 */
export const suppressOnLifecycle: CollectionBeforeChangeHook<
  User & { erasedAt?: null | string }
> = async ({ data, operation, originalDoc, req }) => {
  if (operation === 'validate' || !originalDoc) return data
  const { payload } = req
  const email = typeof originalDoc.email === 'string' ? originalDoc.email : ''
  if (!email || email.endsWith('@deleted.invalid')) return data
  const account = originalDoc.id
  const ofAccount: Where = {
    or: [
      { email: { equals: email.toLowerCase() } },
      { account: { equals: account } },
    ],
  }

  if (data.erasedAt && !originalDoc.erasedAt) {
    await suppressAddress({
      email,
      note: 'Erased under GDPR Article 17 - do not re-add from any import.',
      payload,
      reason: 'erased',
      req,
    })
    throwOnBulkErrors(
      await payload.delete({
        collection: SUBSCRIBERS_SLUG,
        overrideAccess: true,
        req,
        where: ofAccount,
      }),
    )
    // For the erasure's log entry, which names only what was done.
    ;((req.context.erasedAlso ??= []) as string[]).push(
      'the address suppressed so no import adds it again, and its mailing-list rows deleted',
    )
    return data
  }

  if (data.memorializedAt && !originalDoc.memorializedAt) {
    await unsubscribeAllForAddress({ account, email, payload, req })
    await suppressAddress({
      email,
      note: 'Account memorialized - do not mail, and do not re-add from any import.',
      payload,
      reason: 'manual',
      req,
    })
  }

  const moved =
    typeof data.email === 'string' ? data.email.trim().toLowerCase() : ''
  // A closed account's placeholder address is no address to move mail to.
  if (
    moved &&
    moved !== email.toLowerCase() &&
    !moved.endsWith('@deleted.invalid')
  ) {
    const taken = await payload.count({
      collection: SUBSCRIBERS_SLUG,
      overrideAccess: true,
      req,
      where: { email: { equals: moved } },
    })
    if (taken.totalDocs === 0) {
      throwOnBulkErrors(
        await payload.update({
          collection: SUBSCRIBERS_SLUG,
          data: { email: moved },
          depth: 0,
          overrideAccess: true,
          req,
          where: {
            and: [
              { account: { equals: account } },
              { email: { equals: email.toLowerCase() } },
            ],
          },
        }),
      )
    }
  }

  return data
}
