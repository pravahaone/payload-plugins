import type { CollectionSlug } from 'payload'

/**
 * The default slugs of what the module installs and of the uploads and the
 * accounts it reaches for: a site renames any with `contentPlugin({ slugs })`, and every read of one goes through the resolved map.
 */
export const CONTENT_SLUGS = {
  albumPhotos: 'album-photos',
  albums: 'albums',
  biographies: 'biographies',
  facilities: 'facilities',
  footer: 'footer',
  formSubmissions: 'form-submissions',
  forms: 'forms',
  header: 'header',
  legalDocuments: 'legal-documents',
  media: 'media',
  pages: 'pages',
  places: 'places',
  posts: 'posts',
  quotes: 'quotes',
  tags: 'tags',
  timelineEntries: 'timeline-entries',
  users: 'users',
} as const

/** The map as a site names it. */
export type ContentSlugs = { [Key in keyof typeof CONTENT_SLUGS]: string }

/**
 * One slug, typed as its default for the generated types, valued as the site's.
 */
export const slugOf = <Key extends keyof ContentSlugs>(
  slugs: ContentSlugs,
  key: Key,
) => slugs[key] as (typeof CONTENT_SLUGS)[Key]

/** What a link reaches before the site widens it: pages and posts. */
export const linkTargetsOf = (slugs: ContentSlugs): CollectionSlug[] =>
  [slugs.pages, slugs.posts] as CollectionSlug[]

/** The map with a site's names over the defaults. */
export const resolveContentSlugs = (
  slugs: Partial<ContentSlugs> = {},
): ContentSlugs => ({ ...CONTENT_SLUGS, ...slugs })

/** The slug the plugin registers under; a site finds it in `plugins`. */
export const CONTENT_PLUGIN_SLUG = '@pravahaone/payload-content'

/** Where the module keeps its resolved options, on a config's `custom`. */
export const CONTENT_OPTIONS_KEY = 'pravaha.content'

/**
 * The map the module kept on a config, read with nothing beyond this file, for
 * code the site tier reaches; the defaults where the plugin has not run.
 */
export const keptSlugsOf = (config: {
  custom?: Record<string, unknown>
}): ContentSlugs =>
  resolveContentSlugs(
    (
      config.custom?.[CONTENT_OPTIONS_KEY] as
        | { slugs?: Partial<ContentSlugs> }
        | undefined
    )?.slugs,
  )

/**
 * The map for a plugin that extends content's collections, read at its run:
 * content's, the defaults where content is not installed, and a boot error
 * where content runs after it, rather than the defaults in silence.
 */
export const contentSlugsFor = (
  config: { custom?: Record<string, unknown> },
  plugins: Record<string, unknown>,
  reader: string,
): ContentSlugs => {
  if (!config.custom?.[CONTENT_OPTIONS_KEY] && CONTENT_PLUGIN_SLUG in plugins) {
    throw new Error(
      `${reader} reads content's slugs at its run, so its order must be above PLUGIN_ORDER.content.`,
    )
  }
  return keptSlugsOf(config)
}
