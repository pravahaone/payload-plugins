import type { BasePayload, CollectionSlug } from 'payload'

import { contentSlugsOf } from '../../options'
import type { ContentTranslationKeys } from '../../translations'

/**
 * A kind of post: what sort of writing it is, which sets the
 * section of the site it is listed in and the segment its address carries.
 * One per post, asked first; the plugin ships three.
 */
export type PostKind = {
  /** One line the panel shows an author: what it is and where it appears. */
  description: ContentTranslationKeys | (string & {})
  /** The panel's label: a key in the `content` namespace, or a plain string for a site's own kind. */
  label: ContentTranslationKeys | (string & {})
  /** The site segment a post of this kind lives under: `articles` → `/articles/<slug>`. */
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

/** The kind a stored value names, or undefined for one no longer offered. */
export const postKindOf = (
  kinds: readonly PostKind[],
  value: null | string | undefined,
): PostKind | undefined => kinds.find((kind) => kind.value === value)

/** The address a post is stored at: its kind's segment and its slug, without a leading slash. */
export const postStoredPath = (kind: PostKind, slug: string): string =>
  `${kind.segment}/${slug}`

/** The kinds a running Payload's posts collection was built with; the plugin's where it says nothing. */
export const postKindsOf = (payload: BasePayload): readonly PostKind[] =>
  (payload.collections[contentSlugsOf(payload).posts as CollectionSlug]?.config
    .custom?.kinds as readonly PostKind[] | undefined) ?? POST_KINDS
