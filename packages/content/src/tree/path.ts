import {
  APIError,
  ValidationError,
  type CollectionAfterChangeHook,
  type CollectionBeforeChangeHook,
  type CollectionBeforeDeleteHook,
  type CollectionBeforeValidateHook,
  type CollectionSlug,
  type PayloadRequest,
  type TypeWithID,
  type Where,
} from 'payload'
import { slugify } from 'payload/shared'

import { idOf } from '@pravahaone/shared'
import { throwOnBulkErrors } from '@pravahaone/shared/payload'

import { isPublished } from '../lib/published-status'
import { searchableOf } from '../search/registry'

/** A document of a tree, as far as its place in it. */
type TreeNode = TypeWithID & {
  parent?: unknown
  path?: null | string
  slug?: unknown
  title?: unknown
}

/**
 * Payload's `slugify`, which keeps Latin letters and digits only; for text
 * with none, its words in any script joined by hyphens.
 */
const slugOfText = (text: string): string => {
  const latin = slugify(text) ?? ''
  if (/[a-z0-9]/i.test(latin)) return latin
  return text
    .toLocaleLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .join('-')
}

/**
 * An empty slug is the title, slugified; a given one is kept as given. For
 * a tree's plain text `slug`: Payload's own slug field keeps its value
 * unique across the whole collection, and a tree wants it unique among
 * siblings only.
 */
export const deriveSlug: CollectionBeforeValidateHook<TreeNode> = ({
  data,
  originalDoc,
}) => {
  if (!data) return data
  const current = typeof data.slug === 'string' ? data.slug.trim() : ''
  if (current) {
    data.slug = slugOfText(current)
  } else if (!originalDoc?.slug && typeof data.title === 'string') {
    data.slug = slugOfText(data.title)
  }
  return data
}

/** What a tree with a stored path says of itself. */
export type StoredPathOptions = {
  collection: CollectionSlug
  /**
   * Refuse a path for a reason of the collection's own (a path a module
   * serves): the sentence, or nothing. It is shown against the slug.
   */
  reject?: (
    path: string,
    req: PayloadRequest,
  ) => Promise<string | undefined> | string | undefined
  /**
   * A relationship that bounds a tree within the collection: an entry's
   * publication. Paths are unique within it, and a parent must share it.
   * Without one the collection is one tree and a path is unique in it.
   */
  scope?: string
  /** What an editor is told when the path is taken. */
  taken: string
}

const refuseSlug = (
  collection: CollectionSlug,
  message: string,
  req: PayloadRequest,
  path = 'slug',
): never => {
  throw new ValidationError({ collection, errors: [{ message, path }] }, req.t)
}

/**
 * The stored path, from the parent chain: `<parent's path>/<slug>`, kept at
 * every save so an address is answered from one indexed field. Payload's hierarchy computes such a path on read and stores
 * nothing, which leaves an address to be resolved by walking candidates and
 * sibling uniqueness with no constraint to stand on. A document with no
 * slug yet has no path: null never collides in a unique index where an
 * empty string would.
 */
export const storePath =
  ({
    collection,
    reject,
    scope,
    taken,
  }: StoredPathOptions): CollectionBeforeChangeHook<TreeNode> =>
  async ({ data, originalDoc, req }) => {
    const slug = typeof data.slug === 'string' ? data.slug : ''
    if (!slug) {
      data.path = null
      return data
    }
    const parentId = idOf(data.parent)
    if (parentId && originalDoc?.id && parentId === originalDoc.id) {
      refuseSlug(
        collection,
        'A document cannot be its own parent.',
        req,
        'parent',
      )
    }
    const scopeId = scope ? idOf(Reflect.get(data, scope)) : undefined
    if (parentId) {
      const parent = (await req.payload.findByID({
        collection,
        id: parentId,
        depth: 0,
        overrideAccess: true,
        req,
      })) as unknown as Record<string, unknown>
      if (scope && idOf(parent[scope]) !== scopeId) {
        refuseSlug(
          collection,
          `The parent belongs to another ${scope}.`,
          req,
          'parent',
        )
      }
      data.path =
        typeof parent.path === 'string' && parent.path
          ? `${parent.path}/${slug}`
          : slug
    } else {
      data.path = slug
    }

    const refusal = await reject?.(data.path, req)
    if (refusal) refuseSlug(collection, refusal, req)

    // The unique index would refuse the collision too; this names the field.
    const where: Where = {
      and: [
        { path: { equals: data.path } },
        ...(scope && scopeId ? [{ [scope]: { equals: scopeId } }] : []),
        ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
      ],
    }
    if (!scope || scopeId) {
      const found = await req.payload.find({
        collection,
        where,
        depth: 0,
        limit: 1,
        pagination: false,
        overrideAccess: true,
        req,
      })
      if (found.totalDocs > 0) refuseSlug(collection, taken, req)
    }
    return data
  }

/** What happened to a descendant whose ancestor moved. */
export type Moved = {
  id: number | string
  path: string
  previousPath: null | string
  /** Whether it is published in any locale, so its path was ever served. */
  published: boolean
}

/** The options of `syncChildPaths`. */
export type RepathOptions = {
  collection: CollectionSlug
  /**
   * Called for each descendant whose path changed, once it has, to do what
   * the collection's own save would (purge a page's cached URLs): the
   * descendant was not saved, so its hooks did not run.
   */
  onMoved?: (moved: Moved, req: PayloadRequest) => Promise<void> | void
}

const SEARCH = 'search' as CollectionSlug

/** Gives a document's search-index row its new path. */
const readdressSearchRow = async (
  collection: CollectionSlug,
  id: number | string,
  req: PayloadRequest,
): Promise<void> => {
  const { payload } = req
  if (!payload.collections[SEARCH]) return
  const entry = searchableOf(payload).find(
    (candidate) => candidate.collection === collection,
  )
  if (!entry) return
  const document = (await payload.findByID({
    collection,
    id,
    depth: 1,
    overrideAccess: true,
    req,
  })) as unknown as Record<string, unknown>
  const slug =
    entry.toRow?.(document).slug ??
    (entry.addressField && document[entry.addressField]) ??
    document.slug
  if (typeof slug !== 'string') return
  throwOnBulkErrors(
    await payload.update({
      collection: SEARCH,
      data: { slug },
      depth: 0,
      overrideAccess: true,
      req,
      where: {
        and: [
          { 'doc.value': { equals: id } },
          { 'doc.relationTo': { equals: collection } },
        ],
      },
    }),
  )
}

/**
 * A moved or renamed document carries its subtree with it once the move
 * is saved, not while it is a draft. Each descendant's
 * stored path is rewritten where it is kept, the document and its latest
 * version, and nothing else of the descendant is touched.
 *
 * It is not re-saved, though a re-save would recompute the path through
 * `storePath`. Payload's update starts from a document's latest version, so
 * re-saving a published descendant whose editor has a change pending
 * publishes that change: moving a parent would put unreviewed words on the
 * site. A descendant keeps exactly what it said and what it had pending, and
 * only answers at a new address.
 */
export const repathChildren = ({
  collection,
  onMoved,
}: RepathOptions): CollectionAfterChangeHook<TreeNode> => {
  const carry = async (
    parentId: number | string,
    parentPath: null | string,
    req: PayloadRequest,
  ): Promise<void> => {
    const { payload } = req
    // The adapter, not the Local API: every language at once (a status kept
    // per language is an object here, and a path is the same in all), and
    // a Local API call given `req` and a `locale` sets that locale on the
    // shared `req` for the rest of the operation, where the next hook to
    // save something would save it under "all" and fail.
    const children = await payload.db.find({
      collection,
      limit: 500,
      locale: 'all',
      pagination: false,
      req,
      select: { _status: true, path: true, slug: true } as never,
      where: { parent: { equals: parentId } },
    })
    for (const child of children.docs as unknown as {
      _status?: unknown
      id: number | string
      path?: null | string
      slug?: null | string
    }[]) {
      if (!child.slug) continue
      const path = parentPath ? `${parentPath}/${child.slug}` : child.slug
      const previousPath = child.path ?? null
      if (path === previousPath) continue
      await payload.db.updateOne({
        collection,
        data: { path },
        id: child.id,
        req,
        returning: false,
      })
      if (payload.collections[collection]?.config.versions) {
        // By id, never by `where`: asked to update the versions a `where`
        // matches, the adapter inserts an empty one instead.
        const latest = await payload.findVersions({
          collection,
          depth: 0,
          limit: 1,
          overrideAccess: true,
          pagination: false,
          req,
          where: {
            and: [
              { parent: { equals: child.id } },
              { latest: { equals: true } },
            ],
          },
        })
        const [version] = latest.docs
        if (version) {
          await payload.db.updateVersion({
            collection,
            id: version.id,
            req,
            returning: false,
            versionData: { version: { path } },
          })
        }
      }
      await readdressSearchRow(collection, child.id, req)
      await onMoved?.(
        {
          id: child.id,
          path,
          previousPath,
          published: isPublished(child._status),
        },
        req,
      )
      await carry(child.id, path, req)
    }
  }

  // A draft is written to the versions alone, and its subtree stays where
  // it is served. Any other save compares each child's stored path
  // with the one it should have: the previous document is the latest
  // version, a draft perhaps, and may already hold the new path.
  return async ({ doc, draft, operation, req }) => {
    if (operation !== 'update' || draft) return doc
    await carry(doc.id, doc.path ?? null, req)
    return doc
  }
}

/**
 * Builds the hook that refuses to delete a document with others beneath
 * it, since the database would set each child's parent to nothing and leave
 * its path naming a page that is gone.
 */
export const refuseWhileItHasChildren =
  (collection: CollectionSlug): CollectionBeforeDeleteHook =>
  async ({ id, req }) => {
    const children = await req.payload.count({
      collection,
      overrideAccess: true,
      req,
      where: { parent: { equals: id } },
    })
    if (children.totalDocs > 0) {
      // server-string: only the panel deletes a page or an entry, and the panel is in the default language
      throw new APIError(
        `${children.totalDocs === 1 ? 'Another document is' : `${children.totalDocs} documents are`} beneath this one. Move or delete what is beneath it first.`,
        409,
      )
    }
  }
