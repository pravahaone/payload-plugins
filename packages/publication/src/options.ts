import type {
  CollectionConfig,
  CollectionSlug,
  Payload,
  PayloadRequest,
} from 'payload'

import {
  bylineMode,
  CONTENT_SLUGS,
  type BylineMode,
} from '@pravahaone/payload-content/lib'
import { defineOptionsStore } from '@pravahaone/shared/payload'

import {
  PUBLICATION_KINDS,
  publicationKindOf,
  type PublicationKind,
} from './collections/kinds'

/** A site's override, as Payload's ecommerce plugin takes one; the slug stays. */
export type CollectionOverride = (args: {
  defaultCollection: CollectionConfig
}) => CollectionConfig | Promise<CollectionConfig>

/** `defaultCollection` as the site's override returns it; a renamed one is refused. */
export const withOverride = async (
  defaultCollection: CollectionConfig,
  override: CollectionOverride | undefined,
): Promise<CollectionConfig> => {
  const collection = override
    ? await override({ defaultCollection })
    : defaultCollection
  if (collection.slug !== defaultCollection.slug) {
    throw new Error(
      `publication: the override of "${defaultCollection.slug}" renames it "${collection.slug}"; other plugins name it by its slug.`,
    )
  }
  return collection
}

/**
 * A permission the site gives: may the request's person do this? Asked
 * with the person and the config alone and answered at once, so a site
 * passes the same function where Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** Who manages the publications and who reads the restricted ones: required, as ecommerce's staff access is. */
export type PublicationAccess = {
  /** Adds and replaces a publication's files, and reads every file whoever may read it. */
  managePublicationFiles: Permission
  /** Creates and changes publications, their entries and series, says who may read each, and reads them all. */
  managePublications: Permission
  /** Reads the published publications marked restricted; anyone signed in reads those for members. */
  readRestrictedPublications: Permission
  /** Removes a publication's file, which is what readers downloaded. */
  deletePublicationFiles: Permission
}

/**
 * A kind's ePub languages: `true` for every site language, `false` for none,
 * or by code. Without one, the download is the original edition, if uploaded.
 */
type EpubOption = boolean | { locales?: readonly string[] }

type ResolvedEpub = false | { locales?: readonly string[] }

/**
 * The plugin's options, set by the site and never read from the environment; the defaults ask nothing of a site.
 */
export type PublicationOptions = {
  /** Who keeps the publications and who reads the restricted ones. */
  access: PublicationAccess
  /** The path the module's reader pages mount under and reserve. Default `/publications`. */
  basePath?: string
  /**
   * How a publication and an entry credit their authors: `linked`, each a
   * biography (the default); `printed`, names typed as they are shown, with
   * no record behind them; `mixed`, both, the printed after the linked.
   * Where both are `printed` the site needs no biographies collection.
   */
  byline?: { entries?: BylineMode; publications?: BylineMode }
  /**
   * Which kinds get a generated ePub, in which languages, by a kind's
   * `value`; default every kind in every site language. A key that names
   * no kind is refused. A digitized edition generates none.
   */
  epub?: Record<string, EpubOption>
  files?: {
    /**
     * Where local storage keeps the downloads; default `publication-files`
     * beside the working directory, outside `public/`, so every file is
     * served through Payload's file route, which runs the wall.
     */
    staticDir?: string
  }
  /**
   * The kinds a publication may be, in place of the plugin's own
   * (`PUBLICATION_KINDS`); the first is a new publication's. The value is
   * stored as text and checked against this list, so the list changes
   * without a migration.
   */
  kinds?: readonly PublicationKind[]
  /** The plugin's collections as the site would have them, slug aside. */
  overrides?: {
    entries?: CollectionOverride
    files?: CollectionOverride
    publications?: CollectionOverride
    series?: CollectionOverride
  }
  /**
   * The site's collections, already in the config, for covers, `authors` and
   * bylines.
   */
  slugs?: {
    biographies?: CollectionSlug
    /**
     * The upload collection a cover is from.
     * @default 'media'
     */
    media?: CollectionSlug
    /**
     * The auth collection `authors` points at.
     * @default 'users'
     */
    users?: CollectionSlug
  }
}

/** Every option with its default applied. */
export type ResolvedPublicationOptions = {
  access: PublicationAccess
  basePath: string
  byline: { entries: BylineMode; publications: BylineMode }
  /**
   * By a kind's value: `false`, or the locales (`undefined` for every locale
   * of the app).
   */
  epub: Record<string, ResolvedEpub>
  files: { staticDir?: string }
  kinds: readonly PublicationKind[]
  overrides: NonNullable<PublicationOptions['overrides']>
  slugs: {
    biographies: CollectionSlug
    media: CollectionSlug
    users: CollectionSlug
  }
}

/** The default `basePath`. */
export const DEFAULT_BASE_PATH = '/publications'

const resolveEpub = (option: EpubOption | undefined): ResolvedEpub =>
  option === false
    ? false
    : option === true || option === undefined
      ? {}
      : { locales: option.locales }

/**
 * Returns the options with each default applied. Throws when `kinds` is
 * empty or `epub` names a kind `kinds` does not offer.
 */
export const resolvePublicationOptions = (
  options: PublicationOptions,
): ResolvedPublicationOptions => {
  const kinds = options.kinds ?? PUBLICATION_KINDS
  if (kinds.length === 0) {
    throw new Error(
      'publication: `kinds` is empty; a publication is of one of them.',
    )
  }
  const unknown = Object.keys(options.epub ?? {}).filter(
    (value) => !publicationKindOf(kinds, value),
  )
  if (unknown.length > 0) {
    throw new Error(
      `publication: \`epub\` names ${unknown.map((value) => `"${value}"`).join(', ')}, which \`kinds\` does not offer.`,
    )
  }
  return {
    access: options.access,
    basePath: (options.basePath ?? DEFAULT_BASE_PATH).replace(/\/+$/, ''),
    byline: {
      entries: bylineMode(options.byline?.entries),
      publications: bylineMode(options.byline?.publications),
    },
    epub: Object.fromEntries(
      kinds.map(({ value }) => [value, resolveEpub(options.epub?.[value])]),
    ),
    files: { staticDir: options.files?.staticDir },
    kinds,
    overrides: options.overrides ?? {},
    slugs: {
      // Typed as the app's slug, which an app without biographies lacks.
      biographies:
        options.slugs?.biographies ??
        (CONTENT_SLUGS.biographies as CollectionSlug),
      media: options.slugs?.media ?? 'media',
      users: options.slugs?.users ?? 'users',
    },
  }
}

const KEY = 'pravaha.publication'

/** The resolved options, kept on the config and never on a process global. */
export const publicationOptionsStore =
  // Where the plugin is not installed, every permission answers no.
  defineOptionsStore<ResolvedPublicationOptions>(KEY, () =>
    resolvePublicationOptions({
      access: {
        managePublicationFiles: () => false,
        managePublications: () => false,
        readRestrictedPublications: () => false,
        deletePublicationFiles: () => false,
      },
    }),
  )

/** The plugin's options as it resolved them; the defaults where it has not run. */
export const publicationOptions = publicationOptionsStore.read

/**
 * The languages a publication of `kind` gets an ePub in: the kind's list,
 * else every site language; none for a kind switched off or not offered.
 */
const epubLocalesFor = (
  options: ResolvedPublicationOptions,
  kind: string,
  siteLocales: readonly string[],
): readonly string[] => {
  const setting = options.epub[kind]
  if (!setting) return []
  return setting.locales
    ? setting.locales.filter((locale) => siteLocales.includes(locale))
    : siteLocales
}

/** What of a publication decides whether, and in which languages, its ePub is made. */
export type EpubSubject = {
  _status?: null | string
  id: number | string
  kind: string
  provenance?: null | string
}

/**
 * The languages a publication's ePub is generated in: none unless it is
 * published and not digitized, else what `epub` says of its kind.
 */
export const epubLocalesOf = (
  payload: Payload,
  publication: EpubSubject,
): readonly string[] =>
  publication._status !== 'published' || publication.provenance === 'digitized'
    ? []
    : epubLocalesFor(
        publicationOptions(payload),
        publication.kind,
        payload.config.localization
          ? payload.config.localization.localeCodes
          : ['en'],
      )
