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

import { getId, slugifyUnicode } from '@pravahaone/shared'
import {
  isDefaultLocale,
  isPublished,
  throwOnBulkErrors,
} from '@pravahaone/shared/payload'

import { updateWithoutHooks } from '../lib/update-without-hooks'
import { getSearchableRegistrations } from '../search/registry'

/** A document of a tree, as far as its place in it. */
type TreeNode = TypeWithID & {
  parent?: unknown
  path?: null | string
  slug?: unknown
  title?: unknown
}

/**
 * Returns the text as a slug, or nothing where it has no letter or number.
 * In the site's default language it keeps the letters of every script; in
 * another it keeps the Latin ones, and all of them where it has no Latin one.
 */
const slugOfText = (text: string, req: PayloadRequest): string => {
  if (!isDefaultLocale(req)) {
    const latin = slugify(text) ?? ''
    if (/[a-z0-9]/i.test(latin)) return latin
    return text
      .toLocaleLowerCase()
      .split(/[^\p{L}\p{M}\p{N}]+/u)
      .filter(Boolean)
      .join('-')
  }
  const slug = slugifyUnicode(text)
  return /[\p{L}\p{N}]/u.test(slug) ? slug : ''
}

/**
 * Sets an empty slug from the title, slugified; a given one is kept. For a
 * tree's plain text `slug`, since Payload's own slug field is unique across
 * the whole collection and a tree's slug among siblings only.
 */
export const setSlugFromTitle: CollectionBeforeValidateHook<TreeNode> = ({
  data,
  originalDoc,
  req,
}) => {
  if (!data) return data
  const current = typeof data.slug === 'string' ? data.slug.trim() : ''
  if (current) {
    // A slug it already has serves every language, whichever is saved.
    data.slug =
      current === originalDoc?.slug ? current : slugOfText(current, req)
  } else if (!originalDoc?.slug && typeof data.title === 'string') {
    data.slug = slugOfText(data.title, req)
  }
  return data
}

/** The options of `saveTreePath`. */
export type StoredPathOptions = {
  collection: CollectionSlug
  /**
   * Returns why the collection refuses a path (such as one another plugin
   * serves), or nothing. It is shown against the slug.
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

const throwSlugError = (
  collection: CollectionSlug,
  message: string,
  req: PayloadRequest,
  path = 'slug',
): never => {
  throw new ValidationError({ collection, errors: [{ message, path }] }, req.t)
}

/**
 * Builds the hook that sets the stored path from the parent chain,
 * `<parent's path>/<slug>`, at every save, so a document is found by one
 * indexed field. Payload's hierarchy computes such a path on read and
 * stores nothing, which leaves no unique constraint to rely on. A document
 * with no slug yet has no path: null never collides in a unique index
 * where an empty string would.
 */
export const saveTreePath =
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
    const parentId = getId(data.parent)
    if (parentId && originalDoc?.id && parentId === originalDoc.id) {
      throwSlugError(
        collection,
        'A document cannot be its own parent.',
        req,
        'parent',
      )
    }
    const scopeId = scope ? getId(Reflect.get(data, scope)) : undefined
    // Its subtree would stay behind: moved one by one, or not at all.
    if (
      scope &&
      originalDoc?.id !== undefined &&
      getId(Reflect.get(originalDoc, scope)) !== scopeId
    ) {
      const beneath = await req.payload.count({
        collection,
        overrideAccess: true,
        req,
        where: { parent: { equals: originalDoc.id } },
      })
      if (beneath.totalDocs > 0) {
        throwSlugError(
          collection,
          `Documents are beneath this one, and would stay in this ${scope}. Move or delete what is beneath it first.`,
          req,
          scope,
        )
      }
    }
    if (parentId) {
      const parent = (await req.payload.findByID({
        collection,
        id: parentId,
        depth: 0,
        overrideAccess: true,
        req,
      })) as unknown as Record<string, unknown>
      if (scope && getId(parent[scope]) !== scopeId) {
        throwSlugError(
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
    if (refusal) throwSlugError(collection, refusal, req)

    // The unique index would refuse the collision too; this names the field.
    const where: Where = {
      and: [
        { path: { equals: data.path } },
        ...(scope && scopeId ? [{ [scope]: { equals: scopeId } }] : []),
        ...(originalDoc?.id ? [{ id: { not_equals: originalDoc.id } }] : []),
      ],
    }
    if (!scope || scopeId) {
      const found = await req.payload.findOne({
        collection,
        where,
        depth: 0,
        overrideAccess: true,
        req,
      })
      if (found) throwSlugError(collection, taken, req)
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
  const entry = getSearchableRegistrations(payload).find(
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
 * Builds the hook that moves a document's subtree with it once a move or
 * rename is saved, not while it is a draft. Each descendant's stored path
 * is rewritten where it is kept, the document and its latest version, and
 * nothing else of it is touched.
 *
 * Descendants are not saved again: Payload's update starts from a
 * document's latest version, so saving a published descendant with a
 * pending change would publish that change. A descendant keeps what it
 * said and had pending, and only its path changes.
 */
export const syncChildPaths = ({
  collection,
  onMoved,
}: RepathOptions): CollectionAfterChangeHook<TreeNode> => {
  const carry = async (
    parentId: number | string,
    parentPath: null | string,
    req: PayloadRequest,
  ): Promise<void> => {
    const { payload } = req
    // The adapter, not the Local API: every locale at once (a status per
    // locale is an object here, and a path is the same in all); a Local API
    // call given `req` and a `locale` would set it on the shared `req`, and
    // the next hook's save would run under "all" and fail.
    const children = await payload.db.find({
      collection,
      limit: 0,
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
      await updateWithoutHooks({
        collection,
        data: { path },
        id: child.id,
        req,
      })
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
export const assertNoChildren =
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
