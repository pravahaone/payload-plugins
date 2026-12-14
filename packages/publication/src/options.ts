import type { CollectionSlug, Payload, PayloadRequest } from 'payload'

import {
  bylineMode,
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
  publicationKindOf,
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
  disabled: boolean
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
    disabled: options.disabled ?? false,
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
 * else every site language; none for a kind switched off or not offered,
 * and none while the plugin is disabled.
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

/** Whether the entries of a publication of `kind` are numbered: what its kind says. */
export const numberedKind = (payload: Payload, kind: string): boolean =>
  Boolean(publicationKindOf(publicationOptions(payload).kinds, kind)?.numbered)

/** What of a publication decides whether, and in which languages, its ePub is made. */
export type EpubSubject = {
  _status?: null | string
  id: number | string
  kind: string
  provenance?: null | string
}

/**
 * The languages a publication's ePub is generated in: none unless it is
 * published and not digitized, else what `epub` says of its kind. None
 * while the plugin is disabled, so nothing is queued or generated.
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
