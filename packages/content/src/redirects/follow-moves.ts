import {
  ValidationError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionSlug,
  type PayloadRequest,
  type TypeWithID,
} from 'payload'

import { isPublished } from '@pravahaone/shared/payload'

import type { Moved } from '../tree/path'
import {
  dropRulesTo,
  editorRuleAt,
  leaveRule,
  REDIRECTS_SLUG,
  sweepFrom,
} from './rules'

/** A document with a path. */
type Movable = TypeWithID & { _status?: unknown; path?: unknown }

/** The options of `createMoveRedirectHooks`. */
export type FollowMovesOptions = {
  /**
   * Returns a document's path from its stored path, with its leading slash:
   * `/centers/north`.
   */
  address: (path: string) => string
  collection: CollectionSlug
}

/**
 * The document as it is served: its path, and whether it is published in
 * any locale.
 */
type Live = { address: string; path: string; published: boolean }

const CONTEXT = 'pravaha.redirects.live'

/**
 * Returns the document's served path, from the collection's own table,
 * which a draft save leaves alone (Payload writes a draft to the versions
 * table only): the published path while a change is pending, and the
 * draft's own where nothing was ever published.
 */
const readLive = async (
  { address, collection }: FollowMovesOptions,
  id: number | string,
  req: PayloadRequest,
): Promise<Live | null> => {
  const row = (await req.payload.db.findOne({
    collection,
    locale: 'all',
    req,
    where: { id: { equals: id } },
  })) as null | { _status?: unknown; path?: null | string }
  if (!row?.path) return null
  return {
    address: address(row.path),
    path: row.path,
    published: isPublished(row._status),
  }
}

const remembered = (req: PayloadRequest): Map<string, Live | null> => {
  const context = req.context as Record<string, unknown>
  let map = context[CONTEXT] as Map<string, Live | null> | undefined
  if (!map) {
    map = new Map()
    context[CONTEXT] = map
  }
  return map
}

const key = (collection: string, id: number | string): string =>
  `${collection}:${id}`

/**
 * Returns every path the subtree under `path` would have once it moves
 * under `next`, the document's own first: the paths a hand-made rule may be
 * standing on.
 */
const addressesAfterMove = async (
  { address, collection }: FollowMovesOptions,
  path: string,
  next: string,
  req: PayloadRequest,
): Promise<string[]> => {
  const { docs } = await req.payload.find({
    collection,
    depth: 0,
    limit: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { path: true } as never,
    where: { path: { like: `${path}/%` } },
  })
  return [
    address(next),
    ...(docs as unknown as { path?: null | string }[]).flatMap((doc) =>
      doc.path?.startsWith(`${path}/`)
        ? [address(`${next}${doc.path.slice(path.length)}`)]
        : [],
    ),
  ]
}

/**
 * Redirects that follow a moved document. A collection with a
 * stored path lists these hooks after `storePath` and `repathChildren`,
 * and hands `onMoved` to `repathChildren`.
 *
 * Before a change: the address the site serves now is remembered, and a
 * publish that would put the document, or anything beneath it, on an
 * address a hand-made rule stands on is refused by that rule's name.
 *
 * After a change, read from the same table: a document that is published
 * sweeps the automatic rules from the address it now holds, and, if it was
 * published at another address, leaves a rule from there to itself; one
 * that is no longer published takes its automatic rules with it. A
 * descendant carried by the move does the same through `onMoved`, since it
 * was not saved. A draft moved about before its first publish leaves
 * nothing: nobody was given that address.
 */
export const followMoves = (
  options: FollowMovesOptions,
): {
  afterChange: CollectionAfterChangeHook<Movable>
  beforeChange: CollectionBeforeChangeHook<Movable>
  /** Before, not after: the database drops the reference with the document, and the rule would be left pointing at nothing. */
  beforeDelete: CollectionBeforeDeleteHook
  onMoved: (moved: Moved, req: PayloadRequest) => Promise<void>
} => {
  const { address, collection } = options

  const beforeChange: CollectionBeforeChangeHook<Movable> = async ({
    data,
    operation,
    originalDoc,
    req,
  }) => {
    const id = operation === 'update' ? originalDoc?.id : undefined
    const live = id === undefined ? null : await readLive(options, id, req)
    if (id !== undefined) remembered(req).set(key(collection, id), live)

    const path = typeof data.path === 'string' ? data.path : null
    const publishing = data._status === 'published'
    if (!path || !publishing || live?.address === address(path)) return data

    // The subtree is under the path served now, not under a draft's.
    const wanted = await addressesAfterMove(
      options,
      live?.path ?? path,
      path,
      req,
    )
    for (const from of wanted) {
      const rule = await editorRuleAt(from, req)
      if (rule) {
        throw new ValidationError(
          {
            collection,
            errors: [
              {
                message: `A redirect from "${from}" was made by hand and sends visitors elsewhere. Remove or change that rule first, or choose another address.`,
                path: 'slug',
              },
            ],
          },
          req.t,
        )
      }
    }
    return data
  }

  const settle = async (
    id: number | string,
    before: Live | null | undefined,
    req: PayloadRequest,
  ): Promise<void> => {
    if (!req.payload.collections[REDIRECTS_SLUG]) return
    const now = await readLive(options, id, req)
    const destination = { collection, id }
    if (!now?.published) {
      if (before?.published) await dropRulesTo(destination, req)
      return
    }
    await sweepFrom(now.address, req)
    if (before?.published && before.address !== now.address) {
      await leaveRule(before.address, destination, req)
    }
  }

  const afterChange: CollectionAfterChangeHook<Movable> = async ({
    doc,
    req,
  }) => {
    const before = remembered(req).get(key(collection, doc.id))
    await settle(doc.id, before, req)
    return doc
  }

  const beforeDelete: CollectionBeforeDeleteHook = async ({ id, req }) => {
    if (!req.payload.collections[REDIRECTS_SLUG]) return
    await dropRulesTo({ collection, id }, req)
  }

  const onMoved = async (
    { id, path, previousPath, published }: Moved,
    req: PayloadRequest,
  ): Promise<void> => {
    if (!req.payload.collections[REDIRECTS_SLUG] || !published) return
    const destination = { collection, id }
    await sweepFrom(address(path), req)
    if (previousPath) await leaveRule(address(previousPath), destination, req)
  }

  return { afterChange, beforeChange, beforeDelete, onMoved }
}
