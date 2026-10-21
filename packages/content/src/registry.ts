import type { Config, Payload, SanitizedConfig } from 'payload'

import type { ListableEntry, ListingVariant } from './blocks/listing/registry'
import type { SearchableEntry, SearchAccess } from './search/registry'

/**
 * What the modules that list, index or offer blocks hand content, kept on Payload's `config.custom`: made by the
 * first registration, whichever plugin makes it, and read by content's
 * closing plugin once every other has run.
 */
export type ContentRegistry = {
  afterPlugins: ((config: Config) => void)[]
  /** Blocks by set: owners by slug, each set's slugs in order, the sets asked for. */
  blocks: {
    owners: Map<string, string>
    read: Set<string>
    sets: Map<string, string[]>
  }
  listable: Map<string, ListableEntry>
  listingVariants: Map<string, ListingVariant[]>
  searchable: Map<string, SearchableEntry>
  searchAccess: SearchAccess[]
}

/** Where the registry is kept on `config.custom`. */
export const CONTENT_REGISTRY_KEY = 'pravaha.content.registry'

/** Content's registry on the config, made on the first registration. */
export const contentRegistry = (
  source: Config | Payload | SanitizedConfig,
): ContentRegistry => {
  const config = ('config' in source ? source.config : source) as Config
  const kept = config.custom?.[CONTENT_REGISTRY_KEY] as
    | ContentRegistry
    | undefined
  if (kept) return kept
  const made: ContentRegistry = {
    afterPlugins: [],
    blocks: { owners: new Map(), read: new Set(), sets: new Map() },
    listable: new Map(),
    listingVariants: new Map(),
    searchable: new Map(),
    searchAccess: [],
  }
  config.custom = { ...config.custom, [CONTENT_REGISTRY_KEY]: made }
  return made
}

/** Run `step` once every plugin has run, for a part of content that reads what later modules register. */
export const registerAfterPlugins = (
  config: Config,
  step: (config: Config) => void,
): void => {
  contentRegistry(config).afterPlugins.push(step)
}
