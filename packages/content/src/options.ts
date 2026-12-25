import type {
  Config,
  DefaultDocumentIDType,
  Payload,
  PayloadRequest,
  SanitizedConfig,
} from 'payload'

import {
  defineOptionsStore,
  type OptionsSource,
  type Revalidate,
} from '@pravahaone/shared/payload'

import {
  resolveBaseMap,
  type BaseMap,
  type BaseMapOption,
} from './blocks/listing/base-map'
import type { LegalPolicy } from './legal/policy'
import { resolveBylineMode, type BylineMode } from './lib/format-byline'
import type {
  EditorialRecordsOptions,
  RecordCollectionOverride,
} from './records/options'
import {
  CONTENT_OPTIONS_KEY,
  resolveContentSlugs,
  type ContentSlugMap,
} from './slugs'
import type { Media } from './types'

/**
 * A check of whether the request's person holds a permission, as the app
 * passes it; also usable where Payload takes an `Access`.
 */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/**
 * The site's identity in a locale: its name, its description, and the image
 * a page without one of its own is shared with.
 */
export type SiteIdentity = {
  description?: null | string
  image?: DefaultDocumentIDType | Media | null
  name?: null | string
}

/** A group an album's `access` may name, beyond `public` and `member`. */
export type Audience = { key: string; label: string }

/** The `access` option's permissions: who may do what with the content. */
export type ContentAccess = {
  /**
   * Whether the person may create and change albums while each is a draft,
   * set who may see each, and review their photos.
   */
  manageAlbums: Permission
  /** Whether the person may change the header and footer. */
  manageHeaderAndFooter: Permission
  /**
   * Whether the person may build forms, set whom one notifies, and read and
   * delete submissions.
   */
  manageForms: Permission
  /** Whether the person may change an unpublished legal document's text. */
  updateLegalDocuments: Permission
  /**
   * Whether the person may create and change pages while each is a draft,
   * and read unpublished ones.
   */
  managePages: Permission
  /**
   * Whether the person may create and change every post, whoever wrote it,
   * while it is a draft, and read unpublished ones.
   */
  managePosts: Permission
  /** Whether the person may create, change and delete redirects. */
  manageRedirects: Permission
  /** Whether the person may create, change and delete the tags of posts. */
  manageTags: Permission
  /**
   * Whether the person may add photos to an album, and change the ones they
   * added while they wait for review.
   */
  addPhotos: Permission
  /**
   * Whether the person may publish and unpublish the pages, posts, editorial
   * records, albums and legal documents they manage or write, and change or
   * delete a published one.
   */
  publishContent: Permission
  /**
   * Whether the person may create a legal document, as a draft, or delete
   * one that is not published.
   */
  manageLegalDocuments: Permission
  /**
   * Whether the person may write the posts they are listed on as an author,
   * while each is a draft.
   */
  authorPosts: Permission
  /** Whether the person may rebuild the search index by hand. */
  reindexSearch: Permission
}

/** The addresses told of something, read when it happens. */
export type Recipients = (args: {
  payload: Payload
  req?: PayloadRequest
}) => Promise<readonly string[]> | readonly string[]

/** The access where the plugin has not run: nobody works on the content. */
const NOBODY: ContentAccess = {
  manageAlbums: () => false,
  manageHeaderAndFooter: () => false,
  manageForms: () => false,
  updateLegalDocuments: () => false,
  managePages: () => false,
  managePosts: () => false,
  manageRedirects: () => false,
  manageTags: () => false,
  addPhotos: () => false,
  publishContent: () => false,
  manageLegalDocuments: () => false,
  authorPosts: () => false,
  reindexSearch: () => false,
}

/** The plugin's options. It reads no environment variable. */
export type ContentOptions = {
  /** Who may work on the content, and who is in which audience. */
  access: ContentAccess & {
    /**
     * The groups an album's `access` may name, read from the config.
     * @default none
     */
    audiences?: (config: Config | SanitizedConfig) => readonly Audience[]
    /**
     * Whether the request's person is in `audience`, one of those groups.
     * @default nobody is
     */
    inAudience?: (args: {
      audience: string
      req: Pick<PayloadRequest, 'payload' | 'user'>
    }) => boolean
  }
  /** Where and how album photos are stored. */
  albums?: {
    /**
     * Where album photos are kept without a storage adapter: outside any
     * directory the app serves, since each is read through its `access`.
     * @default Payload's: the collection's slug in the working directory
     */
    staticDir?: string
    /**
     * Whether the plugin's Sharp transformer re-encodes the photos, dropping
     * their metadata such as a phone's GPS position, and makes their
     * variants.
     * @default true
     */
    transformer?: boolean
  }
  /** How each collection with a byline credits its authors. */
  byline?: {
    /**
     * The posts' byline: `linked`, each name a biography; `printed`, names
     * typed as they are shown, for an app that keeps no biographies;
     * `mixed`, both, the printed names after the linked ones.
     * @default 'linked'
     */
    posts?: BylineMode
  }
  /** The captcha check on form submissions. */
  captcha?: {
    /**
     * The app's captcha check on a signed-out visitor's form submission,
     * given the token the page sent and the action it was made for; it
     * refuses with `ok: false`. Without it, no submission is checked.
     */
    verify?: (
      token: null | string,
      action: string,
    ) => Promise<{ ok: boolean; reason?: string }>
  }
  /**
   * Whether the plugin adds its collections, globals and fields and nothing
   * that runs: no endpoint, start-up check, form mail or hook on another
   * plugin's collection; of its tasks, only the deletion of expired form
   * submissions still runs. The database schema stays the same, so turning
   * it on or off needs no migration.
   * @default false
   */
  disabled?: boolean
  /**
   * Whether an author can put a footnote in a post, in a page's text and,
   * with the publication plugin, in an entry. The note is kept in the text,
   * so turning it on needs no migration. Before you turn it off, remove the
   * footnotes: a post that has one cannot be published without the option,
   * and the text of a page or an entry that has one does not open.
   * @default false
   */
  footnotes?: boolean
  /**
   * Whether the plugin adds the `glossary` collection: terms with a short
   * meaning, which an author marks in a text by linking the word to its
   * entry.
   * @default false
   */
  glossary?:
    | {
        /**
         * The path of the glossary page, which no page or redirect can then
         * take.
         * @default '/glossary'
         */
        path?: string
      }
    | boolean
  /** The legal documents' options. */
  legal?: {
    /**
     * The app's legal policy: what a legal text may promise and cover.
     * Without it, the legal documents have no feature tags, filled values
     * or policy check.
     */
    policy?: LegalPolicy
  }
  /**
   * The listing map's base map.
   * @default OpenFreeMap's styles
   */
  map?: BaseMapOption
  /** The preview's options. */
  preview?: {
    /**
     * The secret a preview link carries; without it, a route that requires
     * one refuses the link.
     */
    secret?: string
  }
  /**
   * Who is told by email: `legal`, that a published legal document no
   * longer says what is so.
   */
  notify: { legal: Recipients }
  /**
   * The plugin's collections as the app would have them, slug aside, each
   * `({ defaultCollection }) => CollectionConfig` as Payload's ecommerce
   * plugin takes them. The editorial records' are `records.overrides`.
   */
  overrides?: {
    /** The album photos collection's override. */
    albumPhotos?: RecordCollectionOverride
    /** The albums collection's override. */
    albums?: RecordCollectionOverride
    /** The glossary collection's override, where `glossary` is on. */
    glossary?: RecordCollectionOverride
    /** The legal documents collection's override. */
    legalDocuments?: RecordCollectionOverride
    /** The pages collection's override. */
    pages?: RecordCollectionOverride
    /** The posts collection's override. */
    posts?: RecordCollectionOverride
    /** The tags collection's override. */
    tags?: RecordCollectionOverride
  }
  /**
   * The name of the plugin that serves `path`, which a page or a redirect
   * then cannot take; undefined for a free path. Without it, only the
   * content plugin's own paths (`CONTENT_PATHS`) are reserved.
   */
  reservedPathOwner?: (
    config: SanitizedConfig,
    path: string,
  ) => string | undefined
  /**
   * How the app purges what it cached of a changed page, by path and by
   * tag; without it, nothing is purged.
   */
  revalidate?: Revalidate
  /**
   * The editorial records' options, less `access`, which the plugin sets,
   * and `slugMap`, which is this option's.
   */
  records?: Omit<EditorialRecordsOptions, 'access' | 'slugMap'>
  /** The site's own details. */
  site?: {
    /**
     * The site's identity in a locale, which a title, a description and a
     * card fall back to. Without it, or when it throws, each falls back
     * further.
     */
    identity?: (payload: Payload, locale: string) => Promise<SiteIdentity>
  }
  /**
   * The slug of each collection and global, and of the upload and auth
   * collections, where the app's differ from the defaults.
   * @default CONTENT_SLUGS
   */
  slugMap?: Partial<ContentSlugMap>
}

/** Every option with its default applied. */
export type ResolvedContentOptions = {
  access: Required<ContentOptions['access']>
  albums: { staticDir?: string; transformer: boolean }
  byline: { posts: BylineMode }
  captcha: { verify: NonNullable<ContentOptions['captcha']>['verify'] }
  disabled: boolean
  footnotes: boolean
  glossary: false | { path: string }
  legal: { policy: LegalPolicy | undefined }
  map: BaseMap
  notify: ContentOptions['notify']
  overrides: NonNullable<ContentOptions['overrides']>
  preview: { secret: string }
  records: NonNullable<ContentOptions['records']>
  reservedPathOwner: ContentOptions['reservedPathOwner']
  site: { identity: NonNullable<ContentOptions['site']>['identity'] }
  revalidate: Revalidate | undefined
  slugMap: ContentSlugMap
}

/** Returns the options with each default applied. */
export const resolveContentOptions = (
  options: Omit<ContentOptions, 'access' | 'notify'> &
    Partial<Pick<ContentOptions, 'access' | 'notify'>> = {},
): ResolvedContentOptions => ({
  // `NOBODY` only where the plugin has not run; an app passes its own.
  access: {
    ...(options.access ?? NOBODY),
    audiences: options.access?.audiences ?? (() => []),
    inAudience: options.access?.inAudience ?? (() => false),
  },
  albums: {
    staticDir: options.albums?.staticDir,
    transformer: options.albums?.transformer ?? true,
  },
  byline: { posts: resolveBylineMode(options.byline?.posts) },
  captcha: { verify: options.captcha?.verify },
  disabled: options.disabled ?? false,
  footnotes: options.footnotes ?? false,
  glossary: options.glossary
    ? {
        path: (
          (options.glossary !== true && options.glossary.path) ||
          '/glossary'
        ).replace(/\/+$/, ''),
      }
    : false,
  legal: { policy: options.legal?.policy },
  map: resolveBaseMap(options.map),
  notify: options.notify ?? { legal: () => [] },
  overrides: options.overrides ?? {},
  preview: { secret: options.preview?.secret ?? '' },
  records: options.records ?? {},
  reservedPathOwner: options.reservedPathOwner,
  site: { identity: options.site?.identity },
  revalidate: options.revalidate,
  slugMap: resolveContentSlugs(options.slugMap),
})

/** The resolved options, kept on the config and never a process global. */
export const contentOptionsStore = defineOptionsStore<ResolvedContentOptions>(
  CONTENT_OPTIONS_KEY,
  () => resolveContentOptions(),
)

/** Returns the plugin's resolved options; the defaults where it has not run. */
export const getContentOptions = contentOptionsStore.read

/** Returns the slugs of the plugin's collections and globals in this config. */
export const getContentSlugMap = (source: OptionsSource): ContentSlugMap =>
  getContentOptions(source).slugMap
