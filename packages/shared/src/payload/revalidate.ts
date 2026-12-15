import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  CollectionBeforeChangeHook,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import { getSiteLocaleCodes } from './locales'
import { hasSideEffectsDisabled } from './side-effects'

/**
 * How an app refreshes what it cached of its pages, by path and by tag:
 * Next's `revalidatePath` and `revalidateTag`, or its framework's own. A
 * plugin works out what changed and calls these; an app that caches
 * nothing passes none.
 */
export type Revalidate = {
  path: (path: string) => void
  tag: (tag: string) => void
}

/**
 * Revalidates a path under every locale of the app, or under `en` where it
 * has none: every route starts with its locale, the default's included, so
 * `/legal/privacy` is one page per locale.
 */
export const revalidateEveryLocale = (
  revalidate: Revalidate | undefined,
  req: Pick<PayloadRequest, 'payload'>,
  path: string,
): void => {
  if (!revalidate) return
  for (const locale of getSiteLocaleCodes(req.payload)) {
    revalidate.path(`/${locale}${path}`)
  }
}

/**
 * Returns whether a version shows on the site: published, or of a
 * collection without drafts. A stored row of a localized collection holds
 * a status per locale; it shows where any locale is published.
 */
const shows = (doc: unknown): boolean => {
  const status = (doc as { _status?: unknown } | null | undefined)?._status
  if (status && typeof status === 'object')
    return Object.values(status).includes('published')
  return status === undefined || status === 'published'
}

const STORED = 'pravaha.revalidate.stored'

const storedRows = (req: PayloadRequest): Map<string, unknown> => {
  const context = req.context as Record<string, unknown>
  let map = context[STORED] as Map<string, unknown> | undefined
  if (!map) {
    map = new Map()
    context[STORED] = map
  }
  return map
}

/**
 * Returns the hooks that keep a document's cached pages current. After a
 * change that shows on the site, the document's path in every locale and
 * `tags` are revalidated, and so is the path it left when it was shown at
 * another before (unpublished, or its slug changed), which turns a stale
 * page into the 404 it should be. After a delete, the same for its path.
 *
 * The path it was shown at is read from the stored row in `beforeChange`,
 * which a draft leaves alone: Payload's previous document is the latest
 * version, perhaps a draft. `pathOf` gives the path without the locale
 * prefix, `''` for the locale root, or `undefined` for none yet. Nothing
 * runs under `context.disableSideEffects` or `context.disableRevalidate`,
 * or where `revalidate` gives nothing. The hooks run on the request they
 * are given and open no transaction.
 */
export const revalidateAddressed = <T extends TypeWithID>({
  pathOf,
  revalidate,
  tags = [],
}: {
  pathOf: (doc: T) => string | undefined
  /** The app's revalidation, read from the plugin's options on the request. */
  revalidate: (req: PayloadRequest) => Revalidate | undefined
  tags?: readonly string[]
}): {
  afterChange: CollectionAfterChangeHook<T>
  afterDelete: CollectionAfterDeleteHook<T>
  beforeChange: CollectionBeforeChangeHook<T>
} => {
  const purge = (req: PayloadRequest, paths: (string | undefined)[]) => {
    const addressed = [...new Set(paths)].filter(
      (path): path is string => path !== undefined,
    )
    const revalidator = revalidate(req)
    if (addressed.length === 0 || !revalidator) return
    for (const path of addressed) revalidateEveryLocale(revalidator, req, path)
    for (const tag of tags) revalidator.tag(tag)
  }

  return {
    afterChange: ({ collection, doc, previousDoc, req }) => {
      if (hasSideEffectsDisabled(req.context, 'disableRevalidate')) return doc
      const stored = storedRows(req).get(`${collection.slug}:${doc.id}`) as
        | T
        | null
        | undefined
      purge(req, [
        shows(doc) ? pathOf(doc) : undefined,
        // A create's previous document is empty, and has no path.
        previousDoc?.id && shows(previousDoc) ? pathOf(previousDoc) : undefined,
        stored && shows(stored) ? pathOf(stored) : undefined,
      ])
      return doc
    },
    afterDelete: ({ doc, req }) => {
      if (hasSideEffectsDisabled(req.context, 'disableRevalidate')) return doc
      purge(req, [doc ? pathOf(doc) : undefined])
      return doc
    },
    beforeChange: async ({ collection, data, operation, originalDoc, req }) => {
      if (
        operation !== 'update' ||
        originalDoc?.id === undefined ||
        hasSideEffectsDisabled(req.context, 'disableRevalidate') ||
        !revalidate(req)
      ) {
        return data
      }
      storedRows(req).set(
        `${collection.slug}:${originalDoc.id}`,
        await req.payload.db.findOne({
          collection: collection.slug,
          req,
          where: { id: { equals: originalDoc.id } },
        }),
      )
      return data
    },
  }
}
