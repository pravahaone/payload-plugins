import {
  APIError,
  type CollectionBeforeOperationHook,
  type CollectionSlug,
  type PayloadRequest,
} from 'payload'

type Asked = {
  args: { data?: { updatedAt?: unknown }; id?: number | string }
  collection: { slug: string }
  operation: string
  overrideAccess?: boolean
  req: PayloadRequest
}

/**
 * Refuses, with a 409 and `message`, an update by id that keeps access
 * control and sends an `updatedAt` older than the stored row's, as the
 * admin panel's edit form does when opened before the last change. The
 * check also locks the row to the end of the save's transaction. Without
 * `updatedAt` a request is not checked. A `beforeOperation` hook, because
 * only it is told whether access is overridden.
 */
export const assertNoStaleSave =
  (message: (req: PayloadRequest) => string): CollectionBeforeOperationHook =>
  async (asked) => {
    // Payload's type marks one operation of its union deprecated.
    const { args, collection, operation, overrideAccess, req } =
      asked as unknown as Asked
    const { data, id } = args
    if (operation !== 'update' || overrideAccess || id === undefined) return
    const sent =
      typeof data?.updatedAt === 'string' ? new Date(data.updatedAt) : null
    if (!sent || Number.isNaN(sent.getTime())) return
    const slug = collection.slug as CollectionSlug
    const byId = { id: { equals: id } }
    // Writes the sent value, which a current row already holds.
    const held = await req.payload.db.updateOne({
      collection: slug,
      data: { updatedAt: sent.toISOString() },
      options: { atomic: true },
      req,
      where: {
        and: [byId, { updatedAt: { less_than_equal: sent.toISOString() } }],
      },
    })
    if (held) return
    // A document that is gone is left to the update's not-found answer.
    if (!(await req.payload.db.findOne({ collection: slug, req, where: byId })))
      return
    // server-string: said to staff saving from the admin panel, in the words `message` gives in their language
    throw new APIError(message(req), 409)
  }
