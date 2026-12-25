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
  deleteAutomaticRulesTo,
  getEditorRule,
  ensureRedirectFrom,
  REDIRECTS_SLUG,
  deleteAutomaticRulesFrom,
} from './rules'

/** A document with a path, or with a slug it is served by. */
type Movable = TypeWithID & {
  _status?: unknown
  path?: unknown
  slug?: unknown
}

/** The options of `createMoveRedirectHooks`. */
export type FollowMovesOptions = {
  /**
   * Returns a document's path from its `addressField`, with its leading
   * slash: `/centers/north`.
   */
  address: (path: string) => string
  /**
   * The field `address` reads: `path` by default, or `slug` for a
   * collection that stores no path, whose documents have none beneath them.
   */
  addressField?: 'path' | 'slug'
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
const getLiveAddress = async (
  { address, addressField = 'path', collection }: FollowMovesOptions,
  id: number | string,
  req: PayloadRequest,
): Promise<Live | null> => {
  const row = (await req.payload.db.findOne({
    collection,
    locale: 'all',
    req,
    where: { id: { equals: id } },
  })) as null | {
    _status?: unknown
    path?: null | string
    slug?: null | string
  }
  const path = row?.[addressField]
  if (!row || !path) return null
  return {
    address: address(path),
    path,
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
  { address, addressField, collection }: FollowMovesOptions,
  path: string,
  next: string,
  req: PayloadRequest,
): Promise<string[]> => {
  if (addressField === 'slug') return [address(next)]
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
 * Builds the hooks that leave redirects behind a moved document. A
 * collection with a stored path lists them after `saveTreePath` and
 * `syncChildPaths`, and hands `onMoved` to `syncChildPaths`.
 *
 * Before a change, the path served now is remembered, and a publish that
 * would put the document, or anything beneath it, on a path a hand-made
 * rule stands on is refused, naming that rule.
 *
 * After a change, read from the same table: a published document deletes
 * the automatic rules from the path it now holds and, if it was published
 * at another path, leaves a rule from there to itself; one no longer
 * published deletes its automatic rules. A descendant carried by the move
 * does the same through `onMoved`, since it was not saved. A draft moved
 * before its first publish leaves no rule, since its path was never served.
 */
export const createMoveRedirectHooks = (
  options: FollowMovesOptions,
): {
  afterChange: CollectionAfterChangeHook<Movable>
  beforeChange: CollectionBeforeChangeHook<Movable>
  /**
   * Before, not after: the database drops the reference with the document,
   * and the rule would point at nothing.
   */
  beforeDelete: CollectionBeforeDeleteHook
  onMoved: (moved: Moved, req: PayloadRequest) => Promise<void>
} => {
  const { address, addressField = 'path', collection } = options

  const beforeChange: CollectionBeforeChangeHook<Movable> = async ({
    data,
    operation,
    originalDoc,
    req,
  }) => {
    const id = operation === 'update' ? originalDoc?.id : undefined
    const live =
      id === undefined ? null : await getLiveAddress(options, id, req)
    if (id !== undefined) remembered(req).set(key(collection, id), live)

    const value = data[addressField]
    const path = typeof value === 'string' ? value : null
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
      const rule = await getEditorRule(from, req)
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
    const now = await getLiveAddress(options, id, req)
    const destination = { collection, id }
    if (!now?.published) {
      if (before?.published) await deleteAutomaticRulesTo(destination, req)
      return
    }
    await deleteAutomaticRulesFrom(now.address, req)
    if (before?.published && before.address !== now.address) {
      await ensureRedirectFrom(before.address, destination, req)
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
    await deleteAutomaticRulesTo({ collection, id }, req)
  }

  const onMoved = async (
    { id, path, previousPath, published }: Moved,
    req: PayloadRequest,
  ): Promise<void> => {
    if (!req.payload.collections[REDIRECTS_SLUG] || !published) return
    const destination = { collection, id }
    await deleteAutomaticRulesFrom(address(path), req)
    if (previousPath)
      await ensureRedirectFrom(address(previousPath), destination, req)
  }

  return { afterChange, beforeChange, beforeDelete, onMoved }
}
