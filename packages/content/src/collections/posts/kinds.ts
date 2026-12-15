import type { BasePayload, CollectionSlug } from 'payload'

import { getContentSlugMap } from '../../options'
import type { ContentTranslationKeys } from '../../translations'

/**
 * A kind of post: what sort of writing it is, which sets the section of
 * the website it is listed in and the segment of its path. One per post.
 */
export type PostKind = {
  /** One line the panel shows an author: what it is and where it appears. */
  description: ContentTranslationKeys | (string & {})
  /**
   * The panel's label: a key in the `content` namespace, or a plain string
   * for the app's own kind.
   */
  label: ContentTranslationKeys | (string & {})
  /** The path segment of its posts: `articles` → `/articles/<slug>`. */
  segment: string
  /** What is stored; letters, digits and hyphens. */
  value: string
}

/** The kinds the panel offers. */
export const POST_KINDS: readonly PostKind[] = [
  {
    description: 'content:postKinds.articleDescription',
    label: 'content:postKinds.article',
    segment: 'articles',
    value: 'article',
  },
  {
    description: 'content:postKinds.announcementDescription',
    label: 'content:postKinds.announcement',
    segment: 'announcements',
    value: 'announcement',
  },
  {
    description: 'content:postKinds.reportDescription',
    label: 'content:postKinds.report',
    segment: 'reports',
    value: 'report',
  },
] satisfies readonly (Omit<PostKind, 'description' | 'label'> & {
  description: ContentTranslationKeys
  label: ContentTranslationKeys
})[]

/** Returns the kind a stored value names, or undefined if no longer offered. */
export const findPostKind = (
  kinds: readonly PostKind[],
  value: null | string | undefined,
): PostKind | undefined => kinds.find((kind) => kind.value === value)

/** Returns a post's stored path, `<segment>/<slug>`, with no leading slash. */
export const getPostStoredPath = (kind: PostKind, slug: string): string =>
  `${kind.segment}/${slug}`

/** Returns the posts collection's kinds; `POST_KINDS` where it has none. */
export const getPostKinds = (payload: BasePayload): readonly PostKind[] =>
  (payload.collections[getContentSlugMap(payload).posts as CollectionSlug]
    ?.config.custom?.kinds as readonly PostKind[] | undefined) ?? POST_KINDS
