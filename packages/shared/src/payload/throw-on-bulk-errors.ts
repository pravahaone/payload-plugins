/**
 * Returns the result of a bulk `delete` or `update` by `where`, or throws
 * when any document of it failed: Payload answers those with an `errors`
 * array and resolves, so a caller that only awaits counts a failure as done.
 */
export const throwOnBulkErrors = <
  T extends { errors: readonly { message: string }[] },
>(
  result: T,
): T => {
  if (result.errors.length === 0) return result
  throw new Error(
    `${result.errors.length} document(s) failed: ${result.errors.map((each) => each.message).join('; ')}`,
  )
}
