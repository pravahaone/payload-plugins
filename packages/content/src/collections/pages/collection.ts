import {
  ValidationError,
  type BlockSlug,
  type CollectionBeforeValidateHook,
  type CollectionConfig,
  type CollectionSlug,
  type FieldHook,
  type PayloadRequest,
} from 'payload'

import { metaTab } from '@pravahaone/payload-fields/seo'
import { getId } from '@pravahaone/shared'
import {
  isPublished,
  revalidateAddressed,
  revalidateEveryLocale,
  hasSideEffectsDisabled,
} from '@pravahaone/shared/payload'

import {
  canManagePages,
  canManageRecords,
  canReadContent,
  hasAnyPermission,
  createPublishingAccess,
} from '../../access'
import { editorsNote } from '../../fields/editors-note'
import { outlineCheck } from '../../fields/outline-check'
import { setPublishedAt } from '../../fields/set-published-at'
import { hero } from '../../heros/config'
import { HOME_SLUG, buildPagePath } from '../../lib/build-page-path'
import { generatePreviewPath } from '../../lib/preview-path'
import { SITEMAP_TAG } from '../../lib/sitemap-tag'
import { getContentOptions } from '../../options'
import { getPathOwner } from '../../paths'
import { createMoveRedirectHooks } from '../../redirects/create-move-redirect-hooks'
import { getSlug, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'
import {
  setSlugFromTitle,
  assertNoChildren,
  syncChildPaths,
  saveTreePath,
  type Moved,
} from '../../tree/path'
import type { Page } from '../../types'

/**
 * The page's cache hooks: purge a published page's path in every locale,
 * and the sitemap, after a change or a delete.
 */
const revalidatePage = revalidateAddressed<Page>({
  pathOf: buildPagePath,
  revalidate: (req) => getContentOptions(req.payload).revalidate,
  tags: [SITEMAP_TAG],
})

/**
 * Purges a page whose ancestor moved, which has a new path without being
 * saved: the path it left and the one it took, in every locale, and the
 * sitemap. Harmless for a page that is not published, whose paths were
 * never cached.
 */
const revalidateMovedPage = (
  { path, previousPath }: Moved,
  req: PayloadRequest,
): void => {
  const { revalidate } = getContentOptions(req.payload)
  if (hasSideEffectsDisabled(req.context, 'disableRevalidate') || !revalidate)
    return
  if (previousPath)
    revalidateEveryLocale(
      revalidate,
      req,
      buildPagePath({ path: previousPath }),
    )
  revalidateEveryLocale(revalidate, req, buildPagePath({ path }))
  revalidate.tag(SITEMAP_TAG)
}

/**
 * Refuses a page under the home page, which is served at the root by its
 * slug: a child's path would begin `/home/`.
 */
const assertParentNotHome: CollectionBeforeValidateHook<Page> = async ({
  collection,
  data,
  req,
}) => {
  const parentId = getId(data?.parent)
  if (!parentId) return data
  const parent = await req.payload.findByID({
    collection: collection.slug as 'pages',
    id: parentId,
    depth: 0,
    overrideAccess: true,
    req,
  })
  if (parent.slug === HOME_SLUG) {
    throw new ValidationError(
      {
        collection: collection.slug,
        errors: [
          {
            message:
              'The home page is the site’s root and takes no pages beneath it. Leave the parent empty for a top-level page.',
            path: 'parent',
          },
        ],
      },
      req.t,
    )
  }
  return data
}

/**
 * Returns whether a page beneath `id`, at any depth, is published and
 * would move with it.
 */
const publishedBeneath = async (
  collection: CollectionSlug,
  id: number | string,
  req: PayloadRequest,
): Promise<boolean> => {
  // The adapter, in every language, as `syncChildPaths` reads the children
  // it carries: one without a slug stays where it is, with what is beneath.
  const { docs } = await req.payload.db.find({
    collection,
    limit: 0,
    locale: 'all',
    pagination: false,
    req,
    select: { _status: true, slug: true } as never,
    where: { parent: { equals: id } },
  })
  for (const child of docs as unknown as {
    _status?: unknown
    id: number | string
    slug?: null | string
  }[]) {
    if (!child.slug) continue
    if (
      isPublished(child._status) ||
      (await publishedBeneath(collection, child.id, req))
    ) {
      return true
    }
  }
  return false
}

/**
 * Refuses a rename or a move by whoever may not publish while a page
 * beneath is published, since it gives those pages new paths. A write with
 * `overrideAccess` is not checked.
 */
const assertCanChangePath =
  (collection: CollectionSlug): FieldHook<Page> =>
  async ({ data, operation, originalDoc, overrideAccess, req, value }) => {
    if (
      overrideAccess ||
      operation !== 'update' ||
      !originalDoc ||
      (value ?? null) === (originalDoc.path ?? null) ||
      hasAnyPermission(req, 'publishContent') ||
      !(await publishedBeneath(collection, originalDoc.id, req))
    ) {
      return value
    }
    throw new ValidationError(
      {
        collection,
        errors: [
          {
            message:
              'A page beneath this one is published, and its address would change. Renaming or moving this page is for whoever publishes.',
            path:
              getId(data?.parent) === getId(originalDoc.parent)
                ? 'slug'
                : 'parent',
          },
        ],
      },
      req.t,
    )
  }

/** What the pages collection is built from. */
export type PagesOptions = {
  /** The blocks a page's layout offers: the `page` set. */
  blocks: BlockSlug[]
  /** The slugs the collection answers to and reaches for. */
  slugMap: ContentSlugMap
}

/** Returns the path a preview opens: the stored path, else the slug. */
const getDocumentPath = (data: unknown): string => {
  const { path, slug } = (data ?? {}) as { path?: unknown; slug?: unknown }
  return typeof path === 'string' && path
    ? path
    : typeof slug === 'string'
      ? slug
      : ''
}

const createTypedPagesCollection = ({
  blocks,
  slugMap: slugs,
}: PagesOptions): CollectionConfig<'pages'> => {
  const slug = getSlug(slugs, 'pages')
  // The redirects a moved or renamed page leaves behind.
  const pageMoves = createMoveRedirectHooks({
    address: (path) => buildPagePath({ path }) || '/',
    collection: slug,
  })
  return {
    slug,
    // A page's parent is a page. Payload's hierarchy
    // adds `parent` and refuses a circle; the address is `path`, below.
    hierarchy: {
      parentFieldName: 'parent',
      slugField: 'slug',
    },
    // Payload's orderable list: editors drag pages into the order a page's
    // children are listed in, kept as a fractional index in `_order`; a new
    // page goes last.
    orderable: true,
    access: {
      // Pages are the website's structure, so `managePages` only, never an
      // author. Publishing a page, and changing or removing a published one,
      // is `publishContent`'s.
      ...createPublishingAccess(canManagePages),
      read: canReadContent,
      // Payload gives versions `read`'s rule when none is set, and an old
      // published version keeps text since removed: they are for whoever
      // reads drafts.
      readVersions: canManageRecords,
    },
    // What a relationship to a page populates by default, typed by the slug
    // generic, `CollectionConfig<'pages'>`.
    defaultPopulate: {
      title: true,
      slug: true,
      path: true,
    },
    admin: {
      defaultColumns: ['title', 'path', 'updatedAt'],
      livePreview: {
        url: ({ data, locale, req }) =>
          generatePreviewPath({
            slug: getDocumentPath(data),
            collection: slug,
            locale: locale.code,
            req,
          }),
      },
      preview: (data, { locale, req }) =>
        generatePreviewPath({
          slug: getDocumentPath(data),
          collection: slug,
          locale,
          req,
        }),
      useAsTitle: 'title',
    },
    fields: [
      {
        name: 'title',
        type: 'text',
        required: true,
        localized: true,
      },
      {
        type: 'tabs',
        tabs: [
          {
            fields: [hero(slugs)],
            label: tr('content:hero.tab'),
          },
          {
            fields: [
              {
                name: 'layout',
                type: 'blocks',
                blocks,
                required: true,
                admin: {
                  initCollapsed: true,
                },
              },
            ],
            label: tr('content:tabs.content'),
          },
          metaTab({ media: getSlug(slugs, 'media') }),
        ],
      },
      {
        name: 'publishedAt',
        type: 'date',
        admin: {
          position: 'sidebar',
        },
        hooks: { beforeChange: [setPublishedAt] },
      },
      /*
      A text field, not Payload's `slug` field, which is unique across the
      whole collection: a page's slug is unique among its siblings only.
      `setSlugFromTitle` fills it from the title.
    */
      {
        name: 'slug',
        type: 'text',
        index: true,
        admin: {
          description: tr('content:pages.slugDescription'),
          position: 'sidebar',
        },
      },
      {
        name: 'path',
        type: 'text',
        // Not localized: slugs are shared across locales.
        admin: {
          description: tr('content:pages.pathDescription'),
          position: 'sidebar',
          readOnly: true,
        },
        // After `saveTreePath`, which sets the path this compares.
        hooks: { beforeChange: [assertCanChangePath(slug)] },
        index: true,
        unique: true,
      },
      editorsNote(canManagePages),
      outlineCheck,
    ],
    hooks: {
      afterChange: [
        syncChildPaths({
          collection: slug,
          onMoved: async (moved, req) => {
            revalidateMovedPage(moved, req)
            await pageMoves.onMoved(moved, req)
          },
        }),
        // After the subtree: the redirects a move leaves are the page's and
        // its descendants'.
        pageMoves.afterChange,
        revalidatePage.afterChange,
      ],
      beforeChange: [
        // A page cannot take a path a plugin serves (`reservedPathOwner`), at
        // any depth: `/store/checkout` cannot be built out of two pages.
        saveTreePath({
          collection: slug,
          reject: (path, req) => {
            const owner = getPathOwner(req.payload, path)
            return owner
              ? `"/${path}" is reserved by the ${owner} module and cannot be a page’s address.`
              : undefined
          },
          taken:
            'Another page under the same parent already has this slug. Two pages cannot share an address.',
        }),
        // After `saveTreePath`, which is what sets the path this reads.
        pageMoves.beforeChange,
        revalidatePage.beforeChange,
      ],
      beforeValidate: [setSlugFromTitle, assertParentNotHome],
      beforeDelete: [assertNoChildren(slug), pageMoves.beforeDelete],
      afterDelete: [revalidatePage.afterDelete],
    },
    versions: {
      drafts: {
        autosave: {
          interval: 100, // Short, so live preview follows edits closely.
        },
        schedulePublish: true,
      },
      maxPerDoc: 50,
    },
  }
}

// The pre-release generated `PagesSelect<T>` lacks the index
// signature `CollectionConfig`'s `defaultPopulate` expects, so the
// slug-typed config is widened once, here, for `collections: [...]`.

export const createPagesCollection = (
  options: PagesOptions,
): CollectionConfig =>
  createTypedPagesCollection(options) as unknown as CollectionConfig
