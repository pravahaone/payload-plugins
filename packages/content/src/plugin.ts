import { sharpTransformer } from '@payloadcms/transformer-sharp'
import {
  definePlugin,
  type BlockSlug,
  type CollectionSlug,
  type Config,
  type Plugin,
} from 'payload'

import {
  mergeTranslations,
  PLUGIN_ORDER,
  assertPermissionsGiven,
  assertRecipientsGiven,
  applyCollectionOverride,
} from '@pravahaone/shared/payload'

import {
  canManageRecords,
  canReadContent,
  createPublishingAccess,
} from './access'
import { restrictAuthorshipToStaff } from './authorship'
import { Banner } from './blocks/banner/config'
import { callToActionBlock } from './blocks/call-to-action/config'
import { Code } from './blocks/code/config'
import { contentBlock } from './blocks/content/config'
import { documentsBlock } from './blocks/documents/config'
import { formBlock } from './blocks/form/config'
import { galleryBlock } from './blocks/gallery/config'
import {
  installListing,
  registerListingRevalidation,
} from './blocks/listing/register'
import { registerListable } from './blocks/listing/registry'
import { mediaBlock } from './blocks/media/config'
import { navPromoBlock } from './blocks/nav-promo/config'
import { personFactsBlock } from './blocks/person-facts/config'
import { quoteBlock } from './blocks/quote/config'
import {
  getBlockSet,
  assertNoUnreadBlockSets,
  registerBlocks,
  type BlockRegistration,
  type BlockSetName,
} from './blocks/sets'
import { videoEmbedBlock } from './blocks/video-embed/config'
import {
  completeAccessOptions,
  getPassedAccessValues,
} from './collections/albums/access'
import { createAlbumsCollection } from './collections/albums/create-albums-collection'
import {
  createAlbumPhotosCollection,
  PHOTO_SETTINGS,
} from './collections/albums/photos'
import { createGlossaryCollection } from './collections/create-glossary-collection'
import { createTagsCollection } from './collections/create-tags-collection'
import { createLegalDocumentsCollection } from './collections/legal-documents/collection'
import { createPagesCollection } from './collections/pages/collection'
import { createPostsCollection } from './collections/posts/collection'
import { POST_KINDS } from './collections/posts/kinds'
import { formSuggestionsEndpoint } from './endpoints/form-suggestions'
import { quickSearchEndpoint } from './endpoints/quick-search'
import { widenAddressedAfterPlugins } from './fields/addressed'
import { createFooterGlobal } from './globals/footer/global'
import { createHeaderGlobal } from './globals/header/global'
import { PANEL_PRESETS } from './globals/header/presets'
import { completeLegalFeatureOptions } from './legal/features'
import { installLegalPolicy } from './legal/install'
import {
  albumsListable,
  pagesListable,
  postsListable,
  recordsListable,
} from './listable'
import {
  contentOptionsStore,
  resolveContentOptions,
  type ContentOptions,
  type ResolvedContentOptions,
} from './options'
import { CONTENT_PERMISSIONS } from './permissions'
import { formBuilder } from './plugins/form-builder'
import { redirects } from './plugins/redirects'
import { seo } from './plugins/seo'
import type { EditorialRecordsConfig } from './records/options'
import { editorialRecords, sanitizeOptions } from './records/plugin'
import { getContentRegistry, registerAfterPlugins } from './registry'
import { registerSearchable, registerSearchAccess } from './search/registry'
import {
  biographiesSearchable,
  contentSearchable,
} from './search/searchable-entries'
import {
  CONTENT_PLUGIN_SLUG,
  CONTENT_SLUGS,
  getSlug,
  type ContentSlugMap,
} from './slugs'
import { translations } from './translations'

export { CONTENT_PLUGIN_SLUG }

declare module 'payload' {
  interface RegisteredPlugins {
    [CONTENT_PLUGIN_SLUG]: ContentOptions
  }
}

/**
 * Returns the plugin's blocks and the sets each is offered in, in the order
 * an editor is shown them. The listing block is not here: `installListing`
 * makes one per config, since its fields are filled from what was
 * registered as listable. A page's text takes footnotes where `footnotes`
 * is true.
 */
export const contentBlocks = (
  slugs: ContentSlugMap,
  footnotes = false,
): readonly BlockRegistration[] => [
  { block: callToActionBlock(slugs), sets: ['page', 'post'] },
  { block: contentBlock(slugs, footnotes), sets: ['page'] },
  { block: Banner, sets: ['post'] },
  { block: Code, sets: ['post'] },
  { block: mediaBlock(slugs), sets: ['page', 'post'] },
  // What an editor types beyond a paragraph: in a page's layout and inside a
  // post alike.
  {
    block: quoteBlock(
      slugs.biographies as CollectionSlug,
      slugs.quotes as CollectionSlug,
    ),
    sets: ['page', 'post'],
  },
  // A person's page: the facts read from their biography.
  {
    block: personFactsBlock(slugs.biographies as CollectionSlug),
    sets: ['page'],
  },
  { block: galleryBlock(slugs), sets: ['page', 'post'] },
  { block: videoEmbedBlock(slugs), sets: ['page', 'post'] },
  { block: documentsBlock(slugs), sets: ['page', 'post'] },
  { block: formBlock(slugs), sets: ['page'] },
  { block: navPromoBlock(slugs), sets: ['panel'] },
]

/** The blocks under the default slugs. */
export const CONTENT_BLOCKS: readonly BlockRegistration[] =
  contentBlocks(CONTENT_SLUGS)

/**
 * Returns the blocks a field offers, by set. Under `content()`, the set is
 * the registry's, which plugins add to until content's closing plugin has
 * run. Installed alone, the plugin offers its own blocks for the set and
 * adds them to the config here, since nothing completes a registry.
 */
const getBlocks = (
  config: Config,
  set: BlockSetName,
  registry: boolean,
  blocks: readonly BlockRegistration[],
): BlockSlug[] => {
  if (registry) return getBlockSet(config, set)
  const own = blocks.filter(({ sets }) => sets.includes(set))
  for (const { block } of own) {
    if (!config.blocks?.some(({ slug }) => slug === block.slug)) {
      config.blocks = [...(config.blocks ?? []), block]
    }
  }
  return own.map(({ block }) => block.slug as BlockSlug)
}

/**
 * The content plugin: pages built from blocks, posts and their tags, legal
 * documents, albums, a glossary where `glossary` is on, and the header and
 * footer. Under `content()`, whose
 * closing plugin completes them, it keeps the registries other plugins
 * write to: the block sets, the listing block, what is searchable and
 * listable. Alone, it installs its collections with its own blocks.
 *
 * @example
 * ```ts
 * plugins: [contentPlugin({ access, notify: { legal: () => [] } })]
 * ```
 */
export const contentPlugin = definePlugin<ContentOptions>({
  slug: CONTENT_PLUGIN_SLUG,
  order: PLUGIN_ORDER.content,
  plugin: async ({ config: payloadConfig, options, plugins }) => {
    assertPermissionsGiven('content', CONTENT_PERMISSIONS, options.access)
    assertRecipientsGiven('content', ['legal'], options.notify)
    const resolved = resolveContentOptions(options)
    contentOptionsStore.remember(payloadConfig, resolved)
    // The panel's strings, under the `content` namespace; the records plugin
    // merges the same, since it installs alone too, and the app's own
    // values win over both.
    mergeTranslations(payloadConfig, translations)
    const records = recordsConfig(resolved)
    const { slugMap: slugs } = resolved
    const blocks = contentBlocks(slugs, resolved.footnotes)
    // The registries are kept where content's closing plugin completes them.
    const under = Boolean(plugins[CONTENT_CLOSE_PLUGIN_SLUG])

    if (under) {
      registerBlocks(payloadConfig, 'content', blocks)
      installListing(payloadConfig)
      widenAddressedAfterPlugins(payloadConfig)
    }
    const { overrides } = resolved
    const own = [
      await applyCollectionOverride(
        'content',
        createPagesCollection({
          blocks: getBlocks(payloadConfig, 'page', under, blocks),
          slugMap: slugs,
        }),
        overrides.pages,
      ),
      await applyCollectionOverride(
        'content',
        createPostsCollection({
          blocks: getBlocks(payloadConfig, 'post', under, blocks),
          byline: resolved.byline.posts,
          footnotes: resolved.footnotes,
          kinds: POST_KINDS,
          slugMap: slugs,
        }),
        overrides.posts,
      ),
      await applyCollectionOverride(
        'content',
        createTagsCollection(slugs),
        overrides.tags,
      ),
      await applyCollectionOverride(
        'content',
        createLegalDocumentsCollection(slugs, {
          disabled: resolved.disabled,
          policy: Boolean(resolved.legal.policy),
        }),
        overrides.legalDocuments,
      ),
      await applyCollectionOverride(
        'content',
        createAlbumsCollection(slugs),
        overrides.albums,
      ),
      await applyCollectionOverride(
        'content',
        createAlbumPhotosCollection({
          slugMap: slugs,
          staticDir: resolved.albums.staticDir,
        }),
        overrides.albumPhotos,
      ),
      ...(resolved.glossary
        ? [
            await applyCollectionOverride(
              'content',
              createGlossaryCollection(slugs, resolved.glossary.path),
              overrides.glossary,
            ),
          ]
        : []),
    ]
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      ...own.map((config) => restrictAuthorshipToStaff(config)),
    ]
    // The `access` selects offer every audience, which the app finishes
    // declaring only once every plugin has run.
    if (under) registerAfterPlugins(payloadConfig, completeAccessOptions)
    else completeAccessOptions(payloadConfig)
    payloadConfig.globals = [
      ...(payloadConfig.globals ?? []),
      restrictAuthorshipToStaff(
        createHeaderGlobal({
          presets: PANEL_PRESETS,
          slugMap: slugs,
          widgetBlocks: getBlocks(payloadConfig, 'panel', under, blocks),
        }),
      ),
      restrictAuthorshipToStaff(
        createFooterGlobal({
          blocks: getBlocks(payloadConfig, 'footer', under, blocks),
          slugMap: slugs,
        }),
      ),
    ]
    if (under) registerWithModules(payloadConfig, slugs, records)
    // The photos are re-encoded, which drops a phone's GPS with the rest
    // of their metadata, and get their variants; none would keep each as
    // uploaded.
    if (resolved.albums.transformer) {
      payloadConfig.upload = {
        ...payloadConfig.upload,
        transformers: [
          ...(payloadConfig.upload?.transformers ?? []),
          sharpTransformer({
            collections: { [getSlug(slugs, 'albumPhotos')]: PHOTO_SETTINGS },
            slug: 'pravaha-content-albums',
          }),
        ],
      }
    }

    if (resolved.legal.policy) {
      installLegalPolicy(payloadConfig, { disabled: resolved.disabled })
    }

    // Above shapes the schema (fields from the registries, the photos'
    // sizes, the task enum), which a disabled plugin keeps; below runs.
    if (resolved.disabled) return payloadConfig

    payloadConfig.endpoints = [
      ...(payloadConfig.endpoints ?? []),
      quickSearchEndpoint,
      formSuggestionsEndpoint,
    ]
    if (under) registerListingRevalidation(payloadConfig)
    return payloadConfig
  },
})

/**
 * Returns the records' options as the plugin installs them: the app's,
 * with the plugin's slugs and access, publishing a record being
 * `publishContent`'s.
 */
const recordsConfig = ({
  records,
  slugMap: slugs,
}: ResolvedContentOptions): EditorialRecordsConfig => {
  const { create, update: write } = createPublishingAccess(canManageRecords)
  return sanitizeOptions(
    { ...records, access: { create, read: canReadContent, write } },
    slugs,
  )
}

/** Registers the plugin's searchable and listable collections. */
const registerWithModules = (
  payloadConfig: Config,
  slugs: ContentSlugMap,
  records: EditorialRecordsConfig,
) => {
  registerSearchable(payloadConfig, [
    ...contentSearchable(slugs),
    ...biographiesSearchable(records),
  ])
  // Which `access` values an index row's reader passes, for the albums.
  registerSearchAccess(payloadConfig, getPassedAccessValues)
  registerListable(payloadConfig, [
    ...pagesListable(slugs),
    postsListable(POST_KINDS, slugs),
    ...recordsListable(records),
    ...albumsListable(slugs),
  ])
}

/** The slug of content's closing plugin, which `contentPlugin` looks for. */
const CONTENT_CLOSE_PLUGIN_SLUG = '@pravahaone/payload-content/close'

/**
 * Content's closing plugin, which runs once every other plugin has: the
 * steps that read what later plugins registered (the listing block's
 * choices, the `ADDRESSED` fields, the redirects' targets, the albums'
 * audiences), the check that every filled block set is read by some field,
 * and the legal feature tag's options, from `legal.policy`.
 */
const contentClosePlugin = definePlugin({
  slug: CONTENT_CLOSE_PLUGIN_SLUG,
  order: PLUGIN_ORDER.contentClosing,
  plugin: ({ config }) => {
    const registry = getContentRegistry(config)
    for (const step of registry.afterPlugins) step(config)
    assertNoUnreadBlockSets(registry)
    completeLegalFeatureOptions(config)
    return config
  },
})

/**
 * Returns the plugins an app lists for content: `contentPlugin`, its
 * closing plugin, the editorial records with the plugin's access, and the
 * redirects, SEO and form builder plugins it configures. The search index
 * is `searchIndex`, listed separately, which runs after every plugin that
 * registers a searchable collection.
 *
 * @example
 * ```ts
 * plugins: [
 *   ...content({ access, notify: { legal: getLegalKeepers } }),
 *   searchIndex,
 * ]
 * ```
 */
export const content = (options: ContentOptions): Plugin[] => [
  contentPlugin(options),
  contentClosePlugin(),
  // The records are a plugin of their own: they take the content plugin's
  // access as options and know nothing of its registries.
  editorialRecords(recordsConfig(resolveContentOptions(options))),
  redirects,
  seo,
  formBuilder,
]
