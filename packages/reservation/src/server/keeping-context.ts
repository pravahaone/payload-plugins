import type { PayloadRequest } from 'payload'

/**
 * Run a hook's nested writes without handing their context to the hooks
 * after it. A local API call given `req` replaces `req.context` with its
 * own merged over the old, and the operation's later hooks read that: a
 * nested write's skip flag (`skippingHooksOf`) would make them skip too, and a
 * value one hook leaves for the next would be lost. The context is put
 * back, with what `fn` added to the original, once `fn` settles.
 */
export const keepingContext = async <T>(
  req: PayloadRequest,
  fn: () => Promise<T>,
): Promise<T> => {
  const { context } = req
  try {
    return await fn()
  } finally {
    req.context = context
  }
}
