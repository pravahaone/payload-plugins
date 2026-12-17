import { APIError, type CollectionBeforeDeleteHook } from 'payload'

// server-strings: staff - only staff delete an account for good, in the panel

/**
 * Refuses a person's delete of an account for good until the account is
 * erased. Erasure runs every plugin's step for the person, such as adding
 * the address to the do-not-mail list; a delete runs none of them. A merge
 * deletes the account it folds in, and a delete with no user, such as a
 * seed's or a test's, is let through.
 */
export const assertErasedBeforeDelete: CollectionBeforeDeleteHook = async ({
  collection,
  id,
  req,
}) => {
  if (!req.user || req.context.mergingAccounts) return
  const account = (await req.payload.findByID({
    collection: collection.slug,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
    select: { erasedAt: true },
    trash: true,
  })) as null | { erasedAt?: null | string }
  if (!account || account.erasedAt) return
  throw new APIError(
    "Erase this account before you delete it for good. Erasing removes the person's details and adds the address to the do-not-mail list; deleting does neither.",
    409,
  )
}
