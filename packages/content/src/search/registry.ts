import type {
  Config,
  Payload,
  PayloadRequest,
  SanitizedConfig,
  Where,
} from 'payload'

import { getContentRegistry } from '../registry'

/** What a search-index row may carry; a row without `access` is public. */
type SearchRow = {
  access?: string
  authorNames?: string
  bodyText?: string
  slug?: string
  title?: string
}

/** A plugin's registration of a searchable collection; low `priority` first. */
export type SearchableEntry = {
  /** The field `href` reads a document's path from: `slug` by default. */
  addressField?: string
  collection: string
  /** A message key in the plugin's namespace, such as `store.search.group`. */
  label: string
  /** Returns a hit's path from `addressField`; undefined drops the hit. */
  href: (
    locales: readonly string[],
    slug: string,
    locale: string,
  ) => string | undefined
  priority: number
  /**
   * Which documents are public beyond being published: a document it does
   * not match has no row. For a collection that does not publish, its
   * `toRow` gives any other document a row with no path, so the index agrees.
   */
  publicWhere?: Where
  /** The field a document's title is read from; `title` unless said. */
  titleField?: string
  toRow?: (document: Record<string, unknown>) => SearchRow
}

/**
 * Registers collections the search index covers; `searchIndex` runs after
 * every plugin (`PLUGIN_ORDER.overAll`). Registering one again replaces it.
 */
export const registerSearchable = (
  config: Config,
  entries: readonly SearchableEntry[],
): Config => {
  const { searchable } = getContentRegistry(config)
  for (const entry of entries) searchable.set(entry.collection, entry)
  return config
}

/** Returns every registered collection, in registration order. */
export const getSearchableRegistrations = (
  source: Config | Payload | SanitizedConfig,
): readonly SearchableEntry[] => [
  ...getContentRegistry(source).searchable.values(),
]

/** Returns which of a plugin's `access` values the request's person passes. */
export type SearchAccess = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
) => readonly string[]

/** Registers a plugin's reader of the `access` values a person passes. */
export const registerSearchAccess = (
  config: Config,
  passes: SearchAccess,
): Config => {
  getContentRegistry(config).searchAccess.push(passes)
  return config
}

/** Returns every `access` value the request's person passes, across plugins. */
export const getPassedSearchAccessValues = (
  req: Pick<PayloadRequest, 'payload' | 'user'>,
): string[] => [
  ...new Set(
    getContentRegistry(req.payload).searchAccess.flatMap((passes) => [
      ...passes(req),
    ]),
  ),
]
