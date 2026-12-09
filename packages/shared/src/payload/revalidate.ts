import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import { sideEffectsDisabled } from './side-effects'

/**
 * How a site refreshes what it cached of its pages, by path and by tag:
 * Next's `revalidatePath` and `revalidateTag`, or its framework's own. A
 * plugin works out what changed and calls these; a site that caches
 * nothing passes none, and nothing is purged.
 */
export type Revalidate = {
  path: (path: string) => void
  tag: (tag: string) => void
}

/**
 * Purge a path under every site locale. Every route is locale-prefixed,
 * the default language's included, so `/legal/privacy` is one page per
 * language: the site's locales, or `en` where it has none.
 */
export const revalidateEveryLocale = (
  revalidate: Revalidate | undefined,
  req: Pick<PayloadRequest, 'payload'>,
  path: string,
): void => {
  if (!revalidate) return
  const { localization } = req.payload.config
  for (const locale of localization ? localization.localeCodes : ['en']) {
    revalidate.path(`/${locale}${path}`)
  }
}

/** Whether a version shows on the site: published, or a collection without drafts. */
const shows = (doc: unknown): boolean => {
  const status = (doc as { _status?: unknown } | null | undefined)?._status
  return status === undefined || status === 'published'
}

/**
 * The hooks that keep a document's cached pages current. After a change
 * that shows on the site, the document's path in every locale and the
 * given tags are purged; so is the path it left, when it was shown at
 * another address before (unpublished, or its slug changed), which turns a
 * stale page into the 404 it should be. After a delete, the same for the
 * address it had. `pathOf` gives the path without the locale prefix, `''`
 * for the locale root, or `undefined` for a document with no address yet.
 * Nothing runs under `context.disableSideEffects` or
 * `context.disableRevalidate`, which a seed or a CLI write sets outside a
 * request, or where the site passed no `revalidate`.
 * Runs in `afterChange` on the hook's own request and opens no transaction.
 */
export const revalidateAddressed = <T extends TypeWithID>({
  pathOf,
  revalidate,
  tags = [],
}: {
  pathOf: (doc: T) => string | undefined
  /** The site's purge, read from the plugin's options on the request's config. */
  revalidate: (req: PayloadRequest) => Revalidate | undefined
  tags?: readonly string[]
}): {
  afterChange: CollectionAfterChangeHook<T>
  afterDelete: CollectionAfterDeleteHook<T>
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
    afterChange: ({ doc, previousDoc, req }) => {
      if (sideEffectsDisabled(req.context, 'disableRevalidate')) return doc
      purge(req, [
        shows(doc) ? pathOf(doc) : undefined,
        // A create's previous document is empty, and has no path.
        previousDoc?.id && shows(previousDoc) ? pathOf(previousDoc) : undefined,
      ])
      return doc
    },
    afterDelete: ({ doc, req }) => {
      if (sideEffectsDisabled(req.context, 'disableRevalidate')) return doc
      purge(req, [doc ? pathOf(doc) : undefined])
      return doc
    },
  }
}
