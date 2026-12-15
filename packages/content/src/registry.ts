import type { Config, Payload, SanitizedConfig } from 'payload'

import type { ListableEntry, ListingVariant } from './blocks/listing/registry'
import type { SearchableEntry, SearchAccess } from './search/registry'

/**
 * Content's registry, kept on Payload's `config.custom`: what plugins that
 * list, index or offer blocks register. Made by the first registration and
 * read by content's closing plugin once every other plugin has run.
 */
export type ContentRegistry = {
  afterPlugins: ((config: Config) => void)[]
  /** Blocks by set: owners by slug, each set's slugs in order, sets read. */
  blocks: {
    owners: Map<string, string>
    read: Set<string>
    sets: Map<string, string[]>
  }
  listable: Map<string, ListableEntry>
  listingVariants: Map<string, ListingVariant[]>
  searchable: Map<string, SearchableEntry>
  searchAccess: SearchAccess[]
  readerLinks: ReaderLinks[]
}

/** Who reads a body whose links `resolveReaderLinks` fills in. */
export type ReaderLinksContext = {
  locale: string
  payload: Payload
  user: Parameters<Payload['find']>[0]['user']
}

/**
 * A plugin's step that points the links to its documents in a body at
 * their paths.
 */
export type ReaderLinks = <T>(
  context: ReaderLinksContext,
  body: T,
) => Promise<T>

/** Where the registry is kept on `config.custom`. */
export const CONTENT_REGISTRY_KEY = 'pravaha.content.registry'

/** Returns content's registry on the config, made on the first call. */
export const getContentRegistry = (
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
    readerLinks: [],
  }
  config.custom = { ...config.custom, [CONTENT_REGISTRY_KEY]: made }
  return made
}

/**
 * Registers `step` to run once every plugin has run, for a part of content
 * that reads what later plugins register.
 */
export const registerAfterPlugins = (
  config: Config,
  step: (config: Config) => void,
): void => {
  getContentRegistry(config).afterPlugins.push(step)
}

/** Adds a plugin's step to the ones `resolveReaderLinks` runs. */
export const registerReaderLinks = (
  config: Config,
  step: ReaderLinks,
): void => {
  getContentRegistry(config).readerLinks.push(step)
}

/** Returns `body` with each registered step's links filled in. */
export const resolveReaderLinks = async <T>(
  context: ReaderLinksContext,
  body: T,
): Promise<T> => {
  let addressed = body
  for (const step of getContentRegistry(context.payload).readerLinks)
    addressed = await step(context, addressed)
  return addressed
}
