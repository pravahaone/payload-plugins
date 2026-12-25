import {
  BlockquoteFeature,
  BlocksFeature,
  ChecklistFeature,
  HeadingFeature,
  HorizontalRuleFeature,
  InlineCodeFeature,
  lexicalEditor,
  OrderedListFeature,
  UnorderedListFeature,
  UploadFeature,
} from '@payloadcms/richtext-lexical'
import type {
  BlockSlug,
  CollectionBeforeChangeHook,
  CollectionSlug,
  CollectionConfig,
  TextFieldSingleValidation,
} from 'payload'

import { metaTab } from '@pravahaone/payload-fields/seo'
import {
  isPublished,
  revalidateAddressed,
  slugifyValue,
} from '@pravahaone/shared/payload'

import {
  canFieldLevel,
  canManageRecords,
  canReadContent,
  canWritePosts,
  createPublishingAccess,
} from '../../access'
import { footnoteBlock } from '../../blocks/footnote/config'
import { getSelectLabel } from '../../blocks/listing/register'
import {
  REGISTRY_SELECT,
  type RegistrySelectProps,
} from '../../blocks/listing/select'
import { bylineFields } from '../../fields/byline'
import { editorsNote } from '../../fields/editors-note'
import { lowerTopHeading } from '../../fields/lower-top-heading'
import { outlineCheck } from '../../fields/outline-check'
import { setPublishedAt } from '../../fields/set-published-at'
import { buildPostPath } from '../../lib/build-post-path'
import type { BylineMode } from '../../lib/format-byline'
import { generatePreviewPath } from '../../lib/preview-path'
import { SITEMAP_TAG } from '../../lib/sitemap-tag'
import { getContentOptions } from '../../options'
import { createMoveRedirectHooks } from '../../redirects/create-move-redirect-hooks'
import { getSlug, type ContentSlugMap } from '../../slugs'
import { tr } from '../../translations/labels'
import type { Post } from '../../types'
import { findPostKind, getPostStoredPath, type PostKind } from './kinds'

/** What the posts collection is built from. */
export type PostsOptions = {
  /** The blocks a post's rich text may embed: the `post` set. */
  blocks: BlockSlug[]
  /** Which of the byline's fields the post has. */
  byline: BylineMode
  /** Whether a post's text takes footnotes. */
  footnotes: boolean
  /** The kinds a post may be. */
  kinds: readonly PostKind[]
  /** The slugs the collection answers to and links to. */
  slugMap: ContentSlugMap
}

/**
 * The post's cache hooks: purge a published post's path in every locale,
 * and the sitemap, after a change or a delete.
 */
const revalidatePost = revalidateAddressed<Post>({
  pathOf: (post) => buildPostPath(post) || undefined,
  revalidate: (req) => getContentOptions(req.payload).revalidate,
  tags: [SITEMAP_TAG],
})

/**
 * Sets the stored path from the kind's segment and the slug at every save,
 * so a post is found by one indexed field, as a page is. Null where there
 * is no slug yet, since null never collides in the unique index. A post
 * published in its first save is given its slug here, from its title, since
 * the slug field makes one only after this hook.
 */
const setKindPath =
  (kinds: readonly PostKind[]): CollectionBeforeChangeHook<Post> =>
  async ({ data, operation, req }) => {
    if (
      operation === 'create' &&
      isPublished(data._status) &&
      !data.slug &&
      typeof data.title === 'string'
    ) {
      data.slug = await slugifyValue({ data, req, valueToSlugify: data.title })
    }
    const slug = typeof data.slug === 'string' ? data.slug : ''
    const kind = findPostKind(kinds, data.kind) ?? kinds[0]!
    data.path = slug ? getPostStoredPath(kind, slug) : null
    return data
  }

const kindOffered =
  (kinds: readonly PostKind[]): TextFieldSingleValidation =>
  (value, { req }) =>
    findPostKind(kinds, value)
      ? true
      : req.t(
          'content:postKindUnknown' as never,
          { kind: String(value) } as never,
        )

/** Returns the path a preview opens: the stored path, else the slug's. */
const previewAddress = (data: unknown): string =>
  buildPostPath((data ?? {}) as { path?: unknown; slug?: unknown } as never)

const createTypedPostsCollection = ({
  blocks,
  byline,
  footnotes,
  kinds,
  slugMap: slugs,
}: PostsOptions): CollectionConfig<'posts'> => {
  const slug = getSlug(slugs, 'posts')
  // The redirects a post whose kind or slug changed leaves behind.
  const postMoves = createMoveRedirectHooks({
    address: (path) => `/${path}`,
    collection: slug,
  })
  return {
    slug,
    // The kinds the collection was built with, for whatever reads the
    // config at run time: a kind's feed lives at its segment.
    custom: { kinds },
    access: {
      // Only `managePosts` changes a post its person is not an author of
      // (`canWritePosts`). Publishing a post, and changing or removing a
      // published one, is `publishContent`'s.
      ...createPublishingAccess(canWritePosts),
      read: canReadContent,
      // Old published versions keep text since removed: for whoever reads
      // drafts only.
      readVersions: canManageRecords,
    },
    // What a relationship to a post populates by default, typed by the slug
    // generic, `CollectionConfig<'posts'>`.
    defaultPopulate: {
      title: true,
      slug: true,
      kind: true,
      path: true,
      tags: true,
      meta: {
        image: true,
        description: true,
      },
    },
    admin: {
      defaultColumns: ['title', 'kind', 'path', 'updatedAt'],
      livePreview: {
        url: ({ data, locale, req }) =>
          generatePreviewPath({
            collection: slug,
            locale: locale.code,
            path: previewAddress(data),
            req,
          }),
      },
      preview: (data, { locale, req }) =>
        generatePreviewPath({
          collection: slug,
          locale,
          path: previewAddress(data),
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
      // What sort of writing this is, one per post, from `kinds`; stored as
      // text so a kind can be added without a migration.
      {
        name: 'kind',
        type: 'text',
        admin: {
          components: {
            Field: {
              clientProps: {
                options: {
                  '': kinds.map((kind) => ({
                    label: getSelectLabel(
                      kind.label.startsWith('content:')
                        ? tr(kind.label as never)
                        : kind.label,
                      kind.value,
                    ),
                    value: kind.value,
                  })),
                },
              } satisfies RegistrySelectProps,
              path: REGISTRY_SELECT,
            },
          },
          description: tr('content:postKindDescription'),
          position: 'sidebar',
        },
        defaultValue: kinds[0]!.value,
        label: tr('content:postKind'),
        required: true,
        validate: kindOffered(kinds),
      },
      {
        type: 'tabs',
        tabs: [
          {
            fields: [
              {
                name: 'heroImage',
                type: 'upload',
                relationTo: getSlug(slugs, 'media'),
              },
              {
                name: 'content',
                type: 'richText',
                localized: true,
                editor: lexicalEditor({
                  features: ({ rootFeatures }) => [
                    ...rootFeatures,
                    HeadingFeature({
                      enabledHeadingSizes: ['h2', 'h3', 'h4'],
                    }),
                    OrderedListFeature(),
                    UnorderedListFeature(),
                    ChecklistFeature(),
                    BlockquoteFeature(),
                    InlineCodeFeature(),
                    HorizontalRuleFeature(),
                    UploadFeature(),
                    BlocksFeature({
                      blocks,
                      inlineBlocks: footnotes ? [footnoteBlock] : [],
                    }),
                  ],
                }),
                hooks: { afterRead: [lowerTopHeading] },
                label: false,
                required: true,
              },
            ],
            label: tr('content:tabs.content'),
          },
          {
            fields: [
              {
                name: 'relatedPosts',
                type: 'relationship',
                admin: {
                  position: 'sidebar',
                },
                filterOptions: ({ id }) => ({
                  id: {
                    not_in: [id],
                  },
                }),
                hasMany: true,
                relationTo: slug,
              },
              {
                name: 'tags',
                type: 'relationship',
                admin: {
                  position: 'sidebar',
                },
                hasMany: true,
                relationTo: getSlug(slugs, 'tags'),
              },
            ],
            label: tr('content:tabs.meta'),
          },
          metaTab({ media: getSlug(slugs, 'media') }),
        ],
      },
      {
        name: 'publishedAt',
        type: 'date',
        admin: {
          date: {
            pickerAppearance: 'dayAndTime',
          },
          position: 'sidebar',
        },
        hooks: { beforeChange: [setPublishedAt] },
      },
      // Who may edit the post; never shown. Nothing a
      // visitor sees is read from `users`.
      {
        name: 'authors',
        type: 'relationship',
        // An author names co-authors when creating the post; afterwards only
        // `managePosts` changes them. Users, never in a visitor's answer.
        access: {
          read: canFieldLevel('managePosts', 'authorPosts'),
          update: canFieldLevel('managePosts'),
        },
        admin: {
          description: tr('content:posts.authorsDescription'),
          position: 'sidebar',
        },
        hasMany: true,
        relationTo: getSlug(slugs, 'users'),
      },
      // The names a reader sees, as the `byline` option sets them.
      ...bylineFields({
        descriptions: {
          byline: tr('content:posts.bylineDescription'),
          printedByline: tr('content:posts.printedBylineDescription'),
        },
        labels: {
          name: ({ t }) => t('general:name'),
          printedByline: tr('content:posts.printedByline'),
        },
        mode: byline,
        position: 'sidebar',
        relationTo: getSlug(slugs, 'biographies') as CollectionSlug,
      }),
      { name: 'slug', type: 'slug', slugify: slugifyValue, useAsSlug: 'title' },
      {
        name: 'path',
        type: 'text',
        // Not localized: slugs are shared across locales.
        admin: {
          description: tr('content:postPathDescription'),
          position: 'sidebar',
          readOnly: true,
        },
        index: true,
        label: tr('content:postPath'),
        unique: true,
      },
      editorsNote(canWritePosts),
      outlineCheck,
    ],
    hooks: {
      afterChange: [postMoves.afterChange, revalidatePost.afterChange],
      // After `setKindPath`, which is what sets the path the move reads.
      beforeChange: [
        setKindPath(kinds),
        postMoves.beforeChange,
        revalidatePost.beforeChange,
      ],
      beforeDelete: [postMoves.beforeDelete],
      afterDelete: [revalidatePost.afterDelete],
    },
    versions: {
      drafts: {
        autosave: {
          interval: 100, // Short so live preview tracks edits closely.
        },
        schedulePublish: true,
      },
      maxPerDoc: 50,
    },
  }
}

// The pre-release generated `PostsSelect<T>` lacks the index
// signature `CollectionConfig`'s `defaultPopulate` expects, so the
// slug-typed config is widened once, here, for `collections: [...]`.
export const createPostsCollection = (
  options: PostsOptions,
): CollectionConfig =>
  createTypedPostsCollection(options) as unknown as CollectionConfig
