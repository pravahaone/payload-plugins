import { APIError, type CollectionAfterOperationHook } from 'payload'

/**
 * Throws, as an `afterOperation` hook, when a delete of several accounts
 * was refused for any of them, so that the whole delete is rolled back.
 * Payload otherwise keeps the refused account and commits, and what an
 * earlier `beforeDelete` hook deleted for it is lost. A plugin whose hooks
 * delete a user's documents before the user puts this on the app's `users`.
 * It needs a database with transactions.
 */
export const assertNoDeleteRefused: CollectionAfterOperationHook = ({
  operation,
  result,
}) => {
  if (operation !== 'delete' || result.errors.length === 0) return result
  const reasons = [...new Set(result.errors.map(({ message }) => message))]
  throw new APIError(
    `No account was deleted. ${reasons.join(' ')}`,
    409,
    undefined,
    result.errors.every(({ isPublic }) => isPublic),
  )
}
