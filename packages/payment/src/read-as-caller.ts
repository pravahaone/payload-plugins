import { APIError, type CollectionSlug, type PayloadRequest } from 'payload'

/**
 * A document as the request's own user may read it through its collection,
 * at depth 0, or `null` when they may not: what a custom endpoint answers
 * with after it wrote past access, as Payload's REST answers a write, access
 * applied. An answer is never the write's own result, which was read past
 * access: at depth 1 every relationship to `users` in it (a booking's
 * customer, the authorship stamps, whoever took a payment) is the whole
 * account with field access skipped, and at any depth a field closed to the
 * caller is open.
 */
export const readAsCaller = async <T = Record<string, unknown>>(
  req: PayloadRequest,
  collection: CollectionSlug,
  id: number | string,
): Promise<null | T> => {
  try {
    return (await req.payload.findByID({
      collection,
      depth: 0,
      id,
      overrideAccess: false,
      req,
    })) as T
  } catch (error) {
    if (
      error instanceof APIError &&
      (error.status === 403 || error.status === 404)
    ) {
      return null
    }
    throw error
  }
}
