import {
  commitTransaction,
  initTransaction,
  killTransaction,
  type PayloadRequest,
} from 'payload'

/**
 * Runs `work` in a transaction on `req`: Payload's `initTransaction`, the
 * work, `commitTransaction`, and `killTransaction` when it throws, which is
 * then rethrown. Where `req` already carries a transaction, as inside a
 * hook, the work joins it and the owner commits. Every Local API call in
 * `work` must be given `req`, or it runs outside the transaction; a custom
 * endpoint's `req` carries none until this starts one. `lockRow` locks a
 * row for it.
 */
export const withTransaction = async <T>(
  req: PayloadRequest,
  work: () => Promise<T>,
): Promise<T> => {
  const started = await initTransaction(req)
  try {
    const result = await work()
    if (started) await commitTransaction(req)
    return result
  } catch (error) {
    if (started) await killTransaction(req)
    throw error
  }
}
