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
import { bylineMode, type BylineMode } from './lib/format-byline'
import type {
  EditorialRecordsOptions,
  RecordCollectionOverride,
} from './records/options'
import {
  CONTENT_OPTIONS_KEY,
  resolveContentSlugs,
  type ContentSlugs,
} from './slugs'
import type { Media } from './types'

/** A permission the site gives of the request's person, passed where Payload takes an `Access` too. */
export type Permission = (args: {
  req: Pick<PayloadRequest, 'payload' | 'user'>
}) => boolean

/** The site's identity in a language: its name, its description, and the image a page without one of its own is shared with. */
export type SiteIdentity = {
  description?: null | string
  image?: DefaultDocumentIDType | Media | null
  name?: null | string
}

/** A group an album may be walled to, beyond `public` and `member`. */
export type Audience = { key: string; label: string }

/** Who may do what with the site's content: required, as ecommerce's staff access is. */
export type ContentAccess = {
  /** Creates and changes albums while each is a draft, sets who may see each, and reviews their photos. */
  manageAlbums: Permission
  /** Changes the site's header and footer. */
  manageHeaderAndFooter: Permission
  /** Builds forms, says whom one notifies, reads and removes what was sent. */
  manageForms: Permission
  /** Changes the text of a legal document that is not published. */
  updateLegalDocuments: Permission
  /** Creates and changes pages while each is a draft, and reads what is not yet published. */
  managePages: Permission
  /** Creates and changes every post, whoever wrote it, while it is a draft, and reads what is not yet published. */
  managePosts: Permission
  /** Creates, changes and removes the redirects. */
  manageRedirects: Permission
  /** Creates, changes and removes the tags posts are filed under. */
  manageTags: Permission
  /** Adds photos to an album, and changes the ones they added while they wait for review. */
  addPhotos: Permission
  /** Publishes and unpublishes the pages, posts, editorial records, albums and legal documents they manage or write, and changes or removes a published one. */
  publishContent: Permission
  /** Creates a legal document, as a draft, or removes one that is not published. */
  manageLegalDocuments: Permission
  /** Writes the posts they are listed on as an author, while each is a draft. */
  authorPosts: Permission
  /** Rebuilds the search index by hand. */
  reindexSearch: Permission
}

/** The addresses told of something, read when it happens. */
export type Recipients = (args: {
  payload: Payload
  req?: PayloadRequest
}) => Promise<readonly string[]> | readonly string[]

/** Nobody works on the content: where the plugin has not run. */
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

/** What the site passes, once; the plugin reads no environment. */
export type ContentOptions = {
  /** Who works on the site's content, and who is in which audience. */
  access: ContentAccess & {
    /** The groups an album may be walled to, read off the config; none by default. */
    audiences?: (config: Config | SanitizedConfig) => readonly Audience[]
    /** Whether the request's person is in `audience`, one of those groups; nobody by default. */
    inAudience?: (args: {
      audience: string
      req: Pick<PayloadRequest, 'payload' | 'user'>
    }) => boolean
  }
  albums?: {
    /**
     * Where album photos are kept without a storage adapter: outside any
     * directory the site serves, since each is read through its wall.
     */
    staticDir?: string
    /** Whether the module's Sharp transformer re-encodes the photos (stripping a phone's GPS) and makes their variants. */
    transformer?: boolean
  }
  /**
   * How each collection with a byline credits its authors: `linked`, each a
   * biography (the default); `printed`, names typed as they are shown, with
   * no record behind them, for a site that keeps no biographies; `mixed`,
   * both, the printed names after the linked ones.
   */
  byline?: { posts?: BylineMode }
  captcha?: {
    /**
     * The site's captcha check on a signed-out visitor's form submission:
     * the token the page sent and the action it was minted for, which
     * refuses with `ok: false`. None leaves the form unchecked.
     */
    verify?: (
      token: null | string,
      action: string,
    ) => Promise<{ ok: boolean; reason?: string }>
  }
  /**
   * Whether the plugin adds its collections, globals and fields and nothing
   * that runs: no endpoint, start-up check, form mail or hook on another
   * plugin's collection; of its tasks, only the deletion of form submissions
   * past their keeping still runs. The database schema
   * stays the same, so turning it on or off needs no migration.
   * @default false
   */
  disabled?: boolean
  legal?: {
    /**
     * The site's privacy policy, what a legal text may promise and cover
     * (core's `policyOf` under Pravaha). None leaves the legal documents
     * without feature tags, settings' values or the check against them.
     */
    policy?: LegalPolicy
  }
  /** The listing map's base map (`resolveBaseMap`): OpenFreeMap's by default. */
  map?: BaseMapOption
  preview?: {
    /** The secret a preview link carries; without it, a route that requires one refuses it. */
    secret?: string
  }
  /** Who is told, by address, that a published legal document no longer says what is so (`legal`). */
  notify: { legal: Recipients }
  /**
   * The plugin's collections as the site would have them, slug aside:
   * `({ defaultCollection }) => CollectionConfig`, as Payload's ecommerce
   * plugin takes. The editorial records' are `records.overrides`.
   */
  overrides?: {
    albumPhotos?: RecordCollectionOverride
    albums?: RecordCollectionOverride
    legalDocuments?: RecordCollectionOverride
    pages?: RecordCollectionOverride
    posts?: RecordCollectionOverride
    tags?: RecordCollectionOverride
  }
  /**
   * The module serving a site path the site keeps for it, by the module's
   * name (core's `reservedPathOwner` under Pravaha); a page or a redirect
   * cannot take it. None keeps the module's own paths alone.
   */
  reservedPathOwner?: (
    config: SanitizedConfig,
    path: string,
  ) => string | undefined
  /** How the site refreshes what it cached of a page that changed, by path and by tag; none purges nothing. */
  revalidate?: Revalidate
  /** The editorial records' options, less their access, which the module sets, and their slugs, which are `slugs`'. */
  records?: Omit<EditorialRecordsOptions, 'access' | 'slugs'>
  site?: {
    /**
     * The site's identity in a language, which a title, a description and a
     * card fall back to (core's `siteIdentityOf` under Pravaha). None, or a
     * read that fails, and each falls back further.
     */
    identity?: (payload: Payload, locale: string) => Promise<SiteIdentity>
  }
  /** Each collection's and global's slug, and the upload collection's, where the site's names differ. */
  slugs?: Partial<ContentSlugs>
}

/** Every option with its default applied. */
export type ResolvedContentOptions = {
  access: Required<ContentOptions['access']>
  albums: { staticDir?: string; transformer: boolean }
  byline: { posts: BylineMode }
  captcha: { verify: NonNullable<ContentOptions['captcha']>['verify'] }
  disabled: boolean
  legal: { policy: LegalPolicy | undefined }
  map: BaseMap
  notify: ContentOptions['notify']
  overrides: NonNullable<ContentOptions['overrides']>
  preview: { secret: string }
  records: NonNullable<ContentOptions['records']>
  reservedPathOwner: ContentOptions['reservedPathOwner']
  site: { identity: NonNullable<ContentOptions['site']>['identity'] }
  revalidate: Revalidate | undefined
  slugs: ContentSlugs
}

/** The options as the plugin uses them: each with its default. */
export const resolveContentOptions = (
  options: Omit<ContentOptions, 'access' | 'notify'> &
    Partial<Pick<ContentOptions, 'access' | 'notify'>> = {},
): ResolvedContentOptions => ({
  // Only the plugin's own defaults go without them; a site passes its own.
  access: {
    ...(options.access ?? NOBODY),
    audiences: options.access?.audiences ?? (() => []),
    inAudience: options.access?.inAudience ?? (() => false),
  },
  albums: {
    staticDir: options.albums?.staticDir,
    transformer: options.albums?.transformer ?? true,
  },
  byline: { posts: bylineMode(options.byline?.posts) },
  captcha: { verify: options.captcha?.verify },
  disabled: options.disabled ?? false,
  legal: { policy: options.legal?.policy },
  map: resolveBaseMap(options.map),
  notify: options.notify ?? { legal: () => [] },
  overrides: options.overrides ?? {},
  preview: { secret: options.preview?.secret ?? '' },
  records: options.records ?? {},
  reservedPathOwner: options.reservedPathOwner,
  site: { identity: options.site?.identity },
  revalidate: options.revalidate,
  slugs: resolveContentSlugs(options.slugs),
})

/** The resolved options, kept on the config and never a process global. */
export const contentOptionsStore = defineOptionsStore<ResolvedContentOptions>(
  CONTENT_OPTIONS_KEY,
  () => resolveContentOptions(),
)

/** The plugin's options as it resolved them; the defaults where it has not run. */
export const contentOptions = contentOptionsStore.read

/** The slugs the module's collections and globals answer to in this config. */
export const contentSlugsOf = (source: OptionsSource): ContentSlugs =>
  contentOptions(source).slugs
