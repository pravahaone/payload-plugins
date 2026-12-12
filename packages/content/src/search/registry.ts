import type {
  Config,
  Payload,
  PayloadRequest,
  SanitizedConfig,
  Where,
} from 'payload'

import { contentRegistry } from '../registry'

/** What a search-index row may carry; `access` is its document's wall, and a row without one is public. */
type SearchRow = {
  access?: string
  authorNames?: string
  bodyText?: string
  slug?: string
  title?: string
}

/** What a module says about a collection the site's search covers; a lower `priority` ranks first. */
export type SearchableEntry = {
  /** The field a document's address is read from for `href`: `slug` unless said, a tree's stored path. */
  addressField?: string
  collection: string
  /** next-intl message key in the owning module's namespace, e.g. `store.search.group`. */
  label: string
  /** The site path for a hit, from the document's address (`addressField`); `undefined` drops the hit. */
  href: (
    locales: readonly string[],
    slug: string,
    locale: string,
  ) => string | undefined
  priority: number
  /**
   * Which documents are public beyond being published: a document it does
   * not match has no row. For a collection that does not publish, its
   * `toRow` gives any other document a row with no address, so the index agrees.
   */
  publicWhere?: Where
  /** The field a document's title is read from; `title` unless said. */
  titleField?: string
  toRow?: (document: Record<string, unknown>) => SearchRow
}

/**
 * Declare collections the search module indexes; its plugin runs after
 * every module that registers (`PLUGIN_ORDER.overAll`), and a later
 * registration replaces the earlier.
 */
export const registerSearchable = (
  config: Config,
  entries: readonly SearchableEntry[],
): Config => {
  const { searchable } = contentRegistry(config)
  for (const entry of entries) searchable.set(entry.collection, entry)
  return config
}

/** Every registered collection, in registration order. */
export const searchableOf = (
  source: Config | Payload | SanitizedConfig,
): readonly SearchableEntry[] => [
  ...contentRegistry(source).searchable.values(),
]

/** Which of a module's wall values a request's reader passes; the module that walls its documents knows the rule. */
export type SearchAccess = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
) => readonly string[]

/** Say which of a module's wall values a request's reader passes. */
export const registerSearchAccess = (
  config: Config,
  passes: SearchAccess,
): Config => {
  contentRegistry(config).searchAccess.push(passes)
  return config
}

/** Every wall value the request's reader passes, across the modules that registered one. */
export const searchAccessPassedBy = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
): string[] => [
  ...new Set(
    contentRegistry(req.payload).searchAccess.flatMap((passes) => [
      ...passes(req),
    ]),
  ),
]
