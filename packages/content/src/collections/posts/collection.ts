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
import { revalidateAddressed } from '@pravahaone/shared/payload'

import {
  canFieldLevel,
  canRecords,
  draftsOrPublished,
  ownPostsOrAll,
  publishGated,
} from '../../access'
import { selectLabel } from '../../blocks/listing/register'
import {
  REGISTRY_SELECT,
  type RegistrySelectProps,
} from '../../blocks/listing/select'
import { bylineFields } from '../../fields/byline'
import type { BylineMode } from '../../lib/format-byline'
import { postPath } from '../../lib/post-path'
import { generatePreviewPath } from '../../lib/preview-path'
import { SITEMAP_TAG } from '../../lib/sitemap-tag'
import { contentOptions } from '../../options'
import { followMoves } from '../../redirects/follow-moves'
import { slugOf, type ContentSlugs } from '../../slugs'
import { tr } from '../../translations/labels'
import type { Post } from '../../types'
import { postKindOf, postStoredPath, type PostKind } from './kinds'

/**
 * The blocks a post's rich text may embed: the `post` set; the kinds a post may be; the slugs the collection answers
 * to and reaches for.
 */
export type PostsOptions = {
  blocks: BlockSlug[]
  /** Which of the byline's fields the post has. */
  byline: BylineMode
  kinds: readonly PostKind[]
  slugs: ContentSlugs
}

/** A published post's address in every language, and the sitemap, purged after a change or a delete. */
const revalidatePost = revalidateAddressed<Post>({
  pathOf: (post) => postPath(post) || undefined,
  revalidate: (req) => contentOptions(req.payload).revalidate,
  tags: [SITEMAP_TAG],
})

/**
 * The stored address, from the kind's segment and the slug, kept at every
 * save so the site answers from one indexed field, as a page's is. Nothing yet where there is no slug: null never
 * collides in the unique index.
 */
const storeKindPath =
  (kinds: readonly PostKind[]): CollectionBeforeChangeHook<Post> =>
  ({ data }) => {
    const slug = typeof data.slug === 'string' ? data.slug : ''
    const kind = postKindOf(kinds, data.kind) ?? kinds[0]!
    data.path = slug ? postStoredPath(kind, slug) : null
    return data
  }

const kindOffered =
  (kinds: readonly PostKind[]): TextFieldSingleValidation =>
  (value, { req }) =>
    postKindOf(kinds, value)
      ? true
      : req.t(
          'content:postKindUnknown' as never,
          { kind: String(value) } as never,
        )

/** What a preview is asked for: the stored address, or the slug's before there is one. */
const previewAddress = (data: unknown): string =>
  postPath((data ?? {}) as { path?: unknown; slug?: unknown } as never)

const postsConfig = ({
  blocks,
  byline,
  kinds,
  slugs,
}: PostsOptions): CollectionConfig<'posts'> => {
  const slug = slugOf(slugs, 'posts')
  // The redirects a post whose kind or slug changed leaves behind.
  const postMoves = followMoves({
    address: (path) => `/${path}`,
    collection: slug,
  })
  return {
    slug,
    // The kinds the collection was built with, for whatever reads the
    // config at run time: a kind's feed lives at its segment.
    custom: { kinds },
    access: {
      // Whoever writes may start a post; only `content.managePosts` touches a post
      // it is not listed on. `ownPostsOrAll` answers a `Where` for
      // `content.authorPosts`, so an author's list narrows to their own posts and
      // does not refuse. Publishing a post, and changing or removing a
      // published one, is `content.publishContent`'s.
      ...publishGated(ownPostsOrAll),
      read: draftsOrPublished,
      // Old published versions keep text since removed: for whoever reads
      // drafts only.
      readVersions: canRecords,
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
                    label: selectLabel(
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
                relationTo: slugOf(slugs, 'media'),
              },
              {
                name: 'content',
                type: 'richText',
                localized: true,
                editor: lexicalEditor({
                  features: ({ rootFeatures }) => [
                    ...rootFeatures,
                    HeadingFeature({
                      enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'],
                    }),
                    OrderedListFeature(),
                    UnorderedListFeature(),
                    ChecklistFeature(),
                    BlockquoteFeature(),
                    InlineCodeFeature(),
                    HorizontalRuleFeature(),
                    UploadFeature(),
                    BlocksFeature({ blocks }),
                  ],
                }),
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
                relationTo: slugOf(slugs, 'tags'),
              },
            ],
            label: tr('content:tabs.meta'),
          },
          metaTab({ media: slugOf(slugs, 'media') }),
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
        hooks: {
          beforeChange: [
            ({ siblingData, value }) => {
              if (siblingData._status === 'published' && !value) {
                return new Date()
              }
              return value
            },
          ],
        },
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
        relationTo: slugOf(slugs, 'users'),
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
        relationTo: slugOf(slugs, 'biographies') as CollectionSlug,
      }),
      { name: 'slug', type: 'slug', useAsSlug: 'title' },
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
    ],
    hooks: {
      afterChange: [postMoves.afterChange, revalidatePost.afterChange],
      // After `storeKindPath`, which is what sets the path the move reads.
      beforeChange: [storeKindPath(kinds), postMoves.beforeChange],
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
export const posts = (options: PostsOptions): CollectionConfig =>
  postsConfig(options) as unknown as CollectionConfig
