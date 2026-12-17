import type { CollectionSlug, Payload, PayloadRequest } from 'payload'

import {
  resolveBylineMode,
  CONTENT_SLUGS,
  type BylineMode,
} from '@pravahaone/payload-content/lib'
import {
  defineOptionsStore,
  type CollectionOverride,
} from '@pravahaone/shared/payload'

export type { CollectionOverride } from '@pravahaone/shared/payload'

import {
  PUBLICATION_KINDS,
  findPublicationKind,
  type PublicationKind,
} from './collections/kinds'

/**
 * A permission the app gives: a function that answers whether the request's
 * person may do something. It is called with the person and the config
 * alone and answers at once, so the app can pass the same function where
 * Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/**
 * The permissions that decide who manages publications and who reads the
 * restricted ones.
 */
export type PublicationAccess = {
  /**
   * Whether the person may add and replace a publication's files, and read
   * every file.
   */
  managePublicationFiles: Permission
  /**
   * Whether the person may create, change and delete publications, their
   * entries and series, set who may read each, and read them all, drafts
   * included.
   */
  managePublications: Permission
  /**
   * Whether the person may read the published publications whose `access` is
   * `'restricted'`. Anyone signed in reads those whose `access` is `'member'`.
   */
  readRestrictedPublications: Permission
  /** Whether the person may delete a publication's files. */
  deletePublicationFiles: Permission
}

/**
 * A kind's ePub setting: `true` for every locale of the app, `false` for
 * none, or `{ locales }`, the locale codes.
 */
type EpubOption = boolean | { locales?: readonly string[] }

type ResolvedEpub = false | { locales?: readonly string[] }

/** The plugin's options; the plugin reads nothing from the environment. */
export type PublicationOptions = {
  /** Who manages publications and who reads the restricted ones. */
  access: PublicationAccess
  /**
   * The path the app's reader pages are mounted under, which search results
   * and listings link to. A trailing slash is dropped.
   * @default '/publications'
   */
  basePath?: string
  /**
   * How publications and entries credit their authors. Where both are
   * `'printed'`, the app needs no biographies collection.
   */
  byline?: {
    /**
     * How an entry credits its authors: `'linked'`, each a biography;
     * `'printed'`, names typed as they are printed, with no record behind
     * them; `'mixed'`, both, the printed after the linked.
     * @default 'linked'
     */
    entries?: BylineMode
    /**
     * How a publication credits its authors, with the values of `entries`.
     * @default 'linked'
     */
    publications?: BylineMode
  }
  /**
   * Whether the plugin adds its collections, fields and ePub task alone, so
   * the database schema stays the same, and no ePub is queued or generated.
   * Who may read what, the hooks of its own collections and the links to the
   * reader still apply.
   * @default false
   */
  disabled?: boolean
  /**
   * Which kinds get a generated ePub, and in which locales, by a kind's
   * `value`. A key that names no kind throws at start-up. A digitized
   * publication gets none, whatever this says.
   * @default every kind in every locale of the app
   */
  epub?: Record<string, EpubOption>
  /** Where the downloads are stored. */
  files?: {
    /**
     * The directory local storage keeps the downloads in. Keep it outside
     * `public/`: the files are served only through Payload's file route,
     * which checks read access.
     * @default `publication-files` in the working directory
     */
    staticDir?: string
  }
  /**
   * The kinds a publication may be, in place of the plugin's own; the first
   * is a new publication's default. The value is stored as text and checked
   * against this list, so the list changes without a migration. An empty
   * list throws at start-up.
   * @default PUBLICATION_KINDS
   */
  kinds?: readonly PublicationKind[]
  /** Overrides of the plugin's collections; an override keeps the slug. */
  overrides?: {
    /** The override of the `publication-entries` collection. */
    entries?: CollectionOverride
    /** The override of the `publication-files` collection. */
    files?: CollectionOverride
    /** The override of the `publications` collection. */
    publications?: CollectionOverride
    /** The override of the `series` collection. */
    series?: CollectionOverride
  }
  /**
   * The app's collections the plugin's fields point at, which must already
   * be in the config.
   */
  slugMap?: {
    /**
     * The collection a linked byline names.
     * @default 'biographies'
     */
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
  disabled: boolean
  /**
   * By a kind's value: `false`, or the locales (`undefined` for every locale
   * of the app).
   */
  epub: Record<string, ResolvedEpub>
  files: { staticDir?: string }
  kinds: readonly PublicationKind[]
  overrides: NonNullable<PublicationOptions['overrides']>
  slugMap: {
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
    (value) => !findPublicationKind(kinds, value),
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
      entries: resolveBylineMode(options.byline?.entries),
      publications: resolveBylineMode(options.byline?.publications),
    },
    disabled: options.disabled ?? false,
    epub: Object.fromEntries(
      kinds.map(({ value }) => [value, resolveEpub(options.epub?.[value])]),
    ),
    files: { staticDir: options.files?.staticDir },
    kinds,
    overrides: options.overrides ?? {},
    slugMap: {
      // Typed as the app's slug, which an app without biographies lacks.
      biographies:
        options.slugMap?.biographies ??
        (CONTENT_SLUGS.biographies as CollectionSlug),
      media: options.slugMap?.media ?? 'media',
      users: options.slugMap?.users ?? 'users',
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

/**
 * Returns the plugin's resolved options from the config or Payload, or the
 * defaults where the plugin is not installed.
 */
export const getPublicationOptions = publicationOptionsStore.read

/**
 * Returns the locales a publication of `kind` gets an ePub in: the kind's
 * list, else every locale of the app. None for a kind set to `false` or not
 * offered, and none while the plugin is disabled.
 */
const epubLocalesFor = (
  options: ResolvedPublicationOptions,
  kind: string,
  siteLocales: readonly string[],
): readonly string[] => {
  const setting = options.epub[kind]
  if (!setting || options.disabled) return []
  return setting.locales
    ? setting.locales.filter((locale) => siteLocales.includes(locale))
    : siteLocales
}

/**
 * Returns whether a publication of `kind` gets an ePub in any locale,
 * whatever its status, so a change to its entries can mark the ePub out of
 * date for when it is published.
 */
export const hasKindEpub = (payload: Payload, kind: string): boolean =>
  epubLocalesFor(
    getPublicationOptions(payload),
    kind,
    payload.config.localization
      ? payload.config.localization.localeCodes
      : ['en'],
  ).length > 0

/** Returns whether the entries of a publication of `kind` are numbered. */
export const isKindNumbered = (payload: Payload, kind: string): boolean =>
  Boolean(
    findPublicationKind(getPublicationOptions(payload).kinds, kind)?.numbered,
  )

/**
 * The fields of a publication that decide whether, and in which locales, its
 * ePub is generated.
 */
export type EpubSubject = {
  _status?: null | string
  id: number | string
  kind: string
  provenance?: null | string
}

/**
 * Returns the locales a publication's ePub is generated in: none unless it
 * is published and not digitized, else what `epub` says of its kind. None
 * while the plugin is disabled, so nothing is queued or generated.
 */
export const getEpubLocales = (
  payload: Payload,
  publication: EpubSubject,
): readonly string[] =>
  publication._status !== 'published' || publication.provenance === 'digitized'
    ? []
    : epubLocalesFor(
        getPublicationOptions(payload),
        publication.kind,
        payload.config.localization
          ? payload.config.localization.localeCodes
          : ['en'],
      )
