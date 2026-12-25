import type { CollectionSlug } from 'payload'

/**
 * The default slugs of what the plugin installs and of the upload and auth
 * collections it uses; an app renames any with `contentPlugin({ slugMap })`,
 * and every read of one goes through the resolved map.
 */
export const CONTENT_SLUGS = {
  albumPhotos: 'album-photos',
  albums: 'albums',
  biographies: 'biographies',
  facilities: 'facilities',
  footer: 'footer',
  formSubmissions: 'form-submissions',
  forms: 'forms',
  glossary: 'glossary',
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

/** The slugs, as the app names them. */
export type ContentSlugMap = { [Key in keyof typeof CONTENT_SLUGS]: string }

/** Returns one slug, typed as its default for the generated types. */
export const getSlug = <Key extends keyof ContentSlugMap>(
  slugs: ContentSlugMap,
  key: Key,
) => slugs[key] as (typeof CONTENT_SLUGS)[Key]

/** Returns what a link may point at before it is widened: pages and posts. */
export const getLinkTargets = (slugs: ContentSlugMap): CollectionSlug[] =>
  [slugs.pages, slugs.posts] as CollectionSlug[]

/** Returns the slugs with the app's names over the defaults. */
export const resolveContentSlugs = (
  slugs: Partial<ContentSlugMap> = {},
): ContentSlugMap => ({ ...CONTENT_SLUGS, ...slugs })

/** The slug the plugin registers under; an app finds it in `plugins`. */
export const CONTENT_PLUGIN_SLUG = '@pravahaone/payload-content'

/** The `custom` key the plugin keeps its resolved options under. */
export const CONTENT_OPTIONS_KEY = 'pravaha.content'

/**
 * Returns the slugs the plugin kept on a config, importing nothing beyond
 * this file, for code a front end loads; the defaults where the plugin has
 * not run.
 */
export const getContentSlugMapFromConfig = (config: {
  custom?: Record<string, unknown>
}): ContentSlugMap =>
  resolveContentSlugs(
    (
      config.custom?.[CONTENT_OPTIONS_KEY] as
        | { slugMap?: Partial<ContentSlugMap> }
        | undefined
    )?.slugMap,
  )

/**
 * Returns content's slugs for a plugin that extends its collections, read
 * when that plugin runs: the defaults where content is not installed.
 * Throws where content runs after it, rather than return the defaults.
 */
export const requireContentSlugMap = (
  config: { custom?: Record<string, unknown> },
  plugins: Record<string, unknown>,
  reader: string,
): ContentSlugMap => {
  if (!config.custom?.[CONTENT_OPTIONS_KEY] && CONTENT_PLUGIN_SLUG in plugins) {
    throw new Error(
      `${reader} reads content's slugs at its run, so its order must be above PLUGIN_ORDER.content.`,
    )
  }
  return getContentSlugMapFromConfig(config)
}
