import type { BasePayload } from 'payload'

/**
 * Deletes the account `id` where a provider made it and its owner has not
 * accepted the terms, and returns whether it did. Such an account has
 * agreed to nothing and holds nothing, so a member who proves the same
 * identity from their own account takes its place. Through the collection,
 * so its delete hook removes the provider's row and the sessions with it.
 */
export const deleteUnfinishedAccount = async (
  payload: BasePayload,
  id: number | string,
): Promise<boolean> => {
  const account = (await payload.findByID({
    id,
    collection: 'users',
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    select: { joinUnfinished: true },
  })) as null | { joinUnfinished?: boolean | null }
  if (!account?.joinUnfinished) return false
  await payload.delete({ id, collection: 'users', overrideAccess: true })
  return true
}
