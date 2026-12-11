import type { CollectionAfterChangeHook } from 'payload'

import type { User } from '../../types'

/**
 * Writes one `terms-accepted` journal entry per acceptance, whichever path
 * recorded it: the sign-up stamp and the accept-terms endpoint both write a new
 * `termsAcceptedAt`. A save that leaves it as it was, the erasure write that
 * clears it and a merge that carries an earlier one write none. In the save's
 * transaction, so the entry stands or falls with the acceptance.
 */
export const journalTermsAcceptance: CollectionAfterChangeHook<User> = async ({
  data,
  doc,
  previousDoc,
  req,
}) => {
  if (req.context.mergingAccounts) return doc
  if ((data as { erasedAt?: unknown } | undefined)?.erasedAt) return doc
  const at = doc.termsAcceptedAt
  if (!at || at === previousDoc?.termsAcceptedAt) return doc
  await req.payload.create({
    collection: 'user-journal',
    data: {
      detail: acceptanceDetail(doc),
      event: 'terms-accepted',
      user: doc.id,
    },
    depth: 0,
    overrideAccess: true,
    req,
  })
  return doc
}

/** Returns the acceptance in words a member reads in their own download. */
const acceptanceDetail = (
  user: Pick<
    User,
    | 'termsAcceptedLocale'
    | 'termsAcceptedMinimumAge'
    | 'termsAcceptedVersion'
    | 'termsAcceptedVersionId'
  >,
): string =>
  [
    `Accepted the terms of use, version ${user.termsAcceptedVersion ?? 'unknown'}`,
    user.termsAcceptedVersionId
      ? ` (published text ${user.termsAcceptedVersionId})`
      : '',
    user.termsAcceptedLocale
      ? `, on a page in ${user.termsAcceptedLocale}`
      : '',
    typeof user.termsAcceptedMinimumAge === 'number'
      ? `, stating an age of at least ${user.termsAcceptedMinimumAge}`
      : '',
    '.',
  ].join('')
