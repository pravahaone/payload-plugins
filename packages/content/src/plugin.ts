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
  requirePermissions,
  requireRecipients,
  withOverride,
} from '@pravahaone/shared/payload'

import { canRecords, draftsOrPublished, publishGated } from './access'
import { staffOnlyAuthorship } from './authorship'
import { Banner } from './blocks/banner/config'
import { callToActionBlock } from './blocks/call-to-action/config'
import { Code } from './blocks/code/config'
import { contentBlock } from './blocks/content/config'
import { documentsBlock } from './blocks/documents/config'
import { formBlock } from './blocks/form/config'
import { galleryBlock } from './blocks/gallery/config'
import {
  installListing,
  purgeListingsAfterPlugins,
} from './blocks/listing/register'
import { registerListable } from './blocks/listing/registry'
import { mediaBlock } from './blocks/media/config'
import { navPromoBlock } from './blocks/nav-promo/config'
import { personFacts } from './blocks/person-facts/config'
import { quote } from './blocks/quote/config'
import {
  blockSet,
  checkBlockSets,
  registerBlocks,
  type BlockRegistration,
  type BlockSetName,
} from './blocks/sets'
import { videoEmbedBlock } from './blocks/video-embed/config'
import {
  completeAccessOptions,
  accessValuesPassedBeyondPublic,
} from './collections/albums/access'
import { albums } from './collections/albums/albums'
import { albumPhotos, PHOTO_SETTINGS } from './collections/albums/photos'
import { legalDocuments } from './collections/legal-documents/collection'
import { pages } from './collections/pages/collection'
import { posts } from './collections/posts/collection'
import { POST_KINDS } from './collections/posts/kinds'
import { tags } from './collections/tags'
import { formSuggestionsEndpoint } from './endpoints/form-suggestions'
import { quickSearchEndpoint } from './endpoints/quick-search'
import { widenAddressedAfterPlugins } from './fields/addressed'
import { footer } from './globals/footer/global'
import { header } from './globals/header/global'
import { PANEL_PRESETS } from './globals/header/presets'
import { fillLegalFeatures } from './legal/features'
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
import { formBuilder } from './plugins/form-builder'
import { redirects } from './plugins/redirects'
import { seo } from './plugins/seo'
import type { EditorialRecordsConfig } from './records/options'
import { editorialRecords, sanitizeOptions } from './records/plugin'
import { contentRegistry, registerAfterPlugins } from './registry'
import { CONTENT_PERMISSIONS } from './roles'
import { contentSearchable } from './search/config'
import { registerSearchable, registerSearchAccess } from './search/registry'
import {
  CONTENT_PLUGIN_SLUG,
  CONTENT_SLUGS,
  slugOf,
  type ContentSlugs,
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
 * registered as listable.
 */
export const contentBlocks = (
  slugs: ContentSlugs,
): readonly BlockRegistration[] => [
  { block: callToActionBlock(slugs), sets: ['page'] },
  { block: contentBlock(slugs), sets: ['page'] },
  { block: Banner, sets: ['post'] },
  { block: Code, sets: ['post'] },
  { block: mediaBlock(slugs), sets: ['page', 'post'] },
  // What an editor types beyond a paragraph: in a page's layout and inside a
  // post alike.
  {
    block: quote(
      slugs.biographies as CollectionSlug,
      slugs.quotes as CollectionSlug,
    ),
    sets: ['page', 'post'],
  },
  // A person's page: the facts read from their biography.
  { block: personFacts(slugs.biographies as CollectionSlug), sets: ['page'] },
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
 * The blocks a field offers, by set. Installed with `content()`, the set is
 * the module's registry, which every module adds to and which goes on
 * filling until content's closing plugin has run.
 * The plugin alone offers its own blocks for that set, put into the config
 * here, since nothing closes a registry.
 */
const blocksOf = (
  config: Config,
  set: BlockSetName,
  registry: boolean,
  blocks: readonly BlockRegistration[],
): BlockSlug[] => {
  if (registry) return blockSet(config, set)
  const own = blocks.filter(({ sets }) => sets.includes(set))
  for (const { block } of own) {
    if (!config.blocks?.some(({ slug }) => slug === block.slug)) {
      config.blocks = [...(config.blocks ?? []), block]
    }
  }
  return own.map(({ block }) => block.slug as BlockSlug)
}

/**
 * Editorial content as a Payload plugin in the first-party shape: pages built from blocks, posts and their tags, the legal
 * documents, and the header and footer. It installs the same in any site,
 * and asks the site for nothing. Installed with
 * `content()`, whose closing plugin completes them, it keeps the registries
 * other modules write to: the block sets, the listing block, what is
 * searchable and listable; alone, it installs its collections with its own
 * blocks. The records, the redirects, the SEO and the form builder are
 * plugins of their own beside it; `content()` composes them.
 */
export const contentPlugin = definePlugin<ContentOptions>({
  slug: CONTENT_PLUGIN_SLUG,
  order: PLUGIN_ORDER.content,
  plugin: async ({ config: payloadConfig, options, plugins }) => {
    requirePermissions('content', CONTENT_PERMISSIONS, options.access)
    requireRecipients('content', ['legal'], options.notify)
    const resolved = resolveContentOptions(options)
    contentOptionsStore.remember(payloadConfig, resolved)
    // The panel's strings, under the `content` namespace, for the site's
    // languages; the records plugin merges the same, since it installs
    // alone too, and the site's own values win over both.
    mergeTranslations(payloadConfig, translations)
    const records = recordsConfig(resolved)
    const { slugs } = resolved
    const blocks = contentBlocks(slugs)
    // The registries are kept where content's closing plugin completes them.
    const under = Boolean(plugins[CONTENT_CLOSE_PLUGIN_SLUG])

    if (under) {
      registerBlocks(payloadConfig, 'content', blocks)
      installListing(payloadConfig)
      widenAddressedAfterPlugins(payloadConfig)
    }
    const { overrides } = resolved
    const own = [
      await withOverride(
        'content',
        pages({
          blocks: blocksOf(payloadConfig, 'page', under, blocks),
          slugs,
        }),
        overrides.pages,
      ),
      await withOverride(
        'content',
        posts({
          blocks: blocksOf(payloadConfig, 'post', under, blocks),
          byline: resolved.byline.posts,
          kinds: POST_KINDS,
          slugs,
        }),
        overrides.posts,
      ),
      await withOverride('content', tags(slugs), overrides.tags),
      await withOverride(
        'content',
        legalDocuments(slugs, {
          disabled: resolved.disabled,
          policy: Boolean(resolved.legal.policy),
        }),
        overrides.legalDocuments,
      ),
      await withOverride('content', albums(slugs), overrides.albums),
      await withOverride(
        'content',
        albumPhotos({ slugs, staticDir: resolved.albums.staticDir }),
        overrides.albumPhotos,
      ),
    ]
    payloadConfig.collections = [
      ...(payloadConfig.collections ?? []),
      ...own.map((config) => staffOnlyAuthorship(config)),
    ]
    // The `access` selects offer every audience, which the app finishes
    // declaring only once every plugin has run.
    if (under) registerAfterPlugins(payloadConfig, completeAccessOptions)
    else completeAccessOptions(payloadConfig)
    payloadConfig.globals = [
      ...(payloadConfig.globals ?? []),
      staffOnlyAuthorship(
        header({
          presets: PANEL_PRESETS,
          slugs,
          widgetBlocks: blocksOf(payloadConfig, 'panel', under, blocks),
        }),
      ),
      staffOnlyAuthorship(
        footer({
          blocks: blocksOf(payloadConfig, 'footer', under, blocks),
          slugs,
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
            collections: { [slugOf(slugs, 'albumPhotos')]: PHOTO_SETTINGS },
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
    if (under) purgeListingsAfterPlugins(payloadConfig)
    return payloadConfig
  },
})

/**
 * The records' options as the module installs them: the site's, with the
 * module's slugs and its access, publishing a record being
 * `content.publishContent`'s.
 */
const recordsConfig = ({
  records,
  slugs,
}: ResolvedContentOptions): EditorialRecordsConfig => {
  const { create, update: write } = publishGated(canRecords)
  return sanitizeOptions(
    { ...records, access: { create, read: draftsOrPublished, write } },
    slugs,
  )
}

/** What the module writes to its own registries, which content's closing plugin completes. */
const registerWithModules = (
  payloadConfig: Config,
  slugs: ContentSlugs,
  records: EditorialRecordsConfig,
) => {
  registerSearchable(payloadConfig, contentSearchable(slugs))
  // Which audiences an index row's reader is in: the albums' walls.
  registerSearchAccess(payloadConfig, accessValuesPassedBeyondPublic)
  registerListable(payloadConfig, [
    ...pagesListable(slugs),
    postsListable(POST_KINDS, slugs),
    ...recordsListable(records),
    ...albumsListable(slugs),
  ])
}

/** The slug of content's closing plugin; content finds it in `plugins`. */
const CONTENT_CLOSE_PLUGIN_SLUG = '@pravahaone/payload-content/close'

/**
 * Content's part once every other plugin has run: the steps that read what
 * later modules registered (the listing block's choices, the addressed
 * fields, the redirects' targets, the albums' walls), the check that a
 * block set filled is read by some field, and the
 * legal feature tag's options, from the site's policy.
 */
const contentClosePlugin = definePlugin({
  slug: CONTENT_CLOSE_PLUGIN_SLUG,
  order: PLUGIN_ORDER.contentClosing,
  plugin: ({ config }) => {
    const registry = contentRegistry(config)
    for (const step of registry.afterPlugins) step(config)
    checkBlockSets(registry)
    fillLegalFeatures(config)
    return config
  },
})

/**
 * The module as a site lists it: its own plugin, then the records
 * with the module's access, then the redirects, SEO and form-builder
 * integrations it configures, for the app to spread into `plugins`. What
 * the plugin needs of the site it finds in `plugins`. The
 * search index is `searchIndex`, which runs after every module that
 * registers a searchable collection.
 */
export const content = (options: ContentOptions): Plugin[] => [
  contentPlugin(options),
  contentClosePlugin(),
  // The records are a plugin of their own: they take the
  // module's access as options and know nothing of the registry the
  // module wrote to.
  editorialRecords(recordsConfig(resolveContentOptions(options))),
  redirects,
  seo,
  formBuilder,
]
