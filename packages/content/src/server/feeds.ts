import type { Payload, TypedLocale } from 'payload'

import { listingItems, type ListingQuery } from '../blocks/listing/items'
import { filterGroupName } from '../blocks/listing/names'
import { listableOf } from '../blocks/listing/registry'
import { postKindsOf } from '../collections/posts/kinds'
import { localizeHref } from '../lib/localize-href'
import { renderRss, type FeedItem } from '../lib/rss'
import { siteLocaleCodesOf } from '../locales'
import { contentSlugsOf } from '../options'
import { slugOf } from '../slugs'

/** The site path every feed lives under, reserved by the module. */
const FEEDS_SEGMENT = 'feeds'

/** The most a feed carries. */
const FEED_LIMIT = 50

/**
 * A feed as its address resolves it: what to list, and the message keys the
 * app titles it with. `subject` fills the title's `{subject}`.
 */
export type ResolvedFeed = {
  /** The listing the feed renders. */
  query: ListingQuery
  /** `content.feeds.<key>`: `posts`, `kind`, `section`, `tag`, `location`. */
  key: string
  /**
   * The tag's or the location's name; for a kind, its title's key in the
   * module's namespace; for a section, the registration's label, a key from
   * the root.
   */
  subject?: string
  /** The page the feed is of, locale-prefixed. */
  page: string
}

/** The address of a feed, locale-prefixed: `/en/feeds/posts`, `/en/feeds/tags/<slug>`. */
export const feedPath = (locale: string, ...segments: string[]): string =>
  `/${locale}/${FEEDS_SEGMENT}/${segments.join('/')}`

/** A tag and every tag beneath it, by id; the taxonomy is small and walked whole. */
const tagWithDescendants = async (
  payload: Payload,
  id: string,
): Promise<string[]> => {
  const ids = [id]
  let frontier = [id]
  while (frontier.length > 0) {
    const children = await payload.find({
      collection: slugOf(contentSlugsOf(payload), 'tags'),
      depth: 0,
      limit: 200,
      pagination: false,
      select: { id: true } as never,
      where: { parent: { in: frontier } },
      overrideAccess: true,
    })
    frontier = (children.docs as { id: number | string }[])
      .map((tag) => String(tag.id))
      .filter((child) => !ids.includes(child))
    ids.push(...frontier)
  }
  return ids
}

/** The published document of a collection at a slug, as a visitor sees it, or nothing. */
const findBySlug = async (
  payload: Payload,
  collection: string,
  slug: string,
  locale: string,
): Promise<null | {
  id: string
  name?: string
  title?: string
  slug?: string
}> => {
  const result = await payload.find({
    collection: collection as never,
    depth: 0,
    limit: 1,
    locale: locale as TypedLocale,
    overrideAccess: false,
    pagination: false,
    where: { slug: { equals: slug } },
  })
  return (result.docs[0] as never) ?? null
}

export const createFeeds = (getPayload: () => Promise<Payload>) => {
  /**
   * What a feed address names, or nothing: `posts` (every post), a kind's
   * segment (`articles`), `tags/<slug>` (the tag and every tag
   * beneath it), `locations/<slug>` (posts that name it, where the
   * location module extended posts), and the segment a listable
   * registration names as its `feed` (`publications`). Every feed is a listing query a
   * visitor may read, so a walled document is never in one.
   */
  const resolveFeed = async (
    segments: readonly string[],
    locale: string,
  ): Promise<null | ResolvedFeed> => {
    const payload = await getPayload()
    const slugs = contentSlugsOf(payload)
    const entries = listableOf(payload)
    const posts = entries.find((entry) => entry.collection === slugs.posts)
    const [head, slug] = segments
    if (!head) return null
    if (head === 'posts' && !slug && posts) {
      return {
        key: 'posts',
        page: localizeHref(siteLocaleCodesOf(payload), '/posts', locale) ?? '/',
        query: {
          collection: slugs.posts,
          limit: FEED_LIMIT,
          sort: 'newest',
          source: 'collection',
        },
      }
    }
    const section = slug
      ? undefined
      : entries.find((entry) => entry.feed?.segment === head)
    if (section?.feed) {
      return {
        key: 'section',
        page:
          localizeHref(siteLocaleCodesOf(payload), section.feed.page, locale) ??
          '/',
        query: {
          collection: section.collection,
          limit: FEED_LIMIT,
          sort: 'newest',
          source: 'collection',
        },
        subject: section.label,
      }
    }
    if (!posts) return null
    const postFilters = (filters: Record<string, unknown>): ListingQuery => ({
      collection: slugs.posts,
      filters: { [filterGroupName(slugs.posts)]: filters },
      limit: FEED_LIMIT,
      sort: 'newest',
      source: 'collection',
    })
    if (head === 'tags' && slug) {
      const tag = await findBySlug(payload, slugs.tags, slug, locale)
      if (!tag) return null
      return {
        key: 'tag',
        page: localizeHref(siteLocaleCodesOf(payload), '/posts', locale) ?? '/',
        query: postFilters({
          tags: await tagWithDescendants(payload, tag.id),
        }),
        subject: tag.title,
      }
    }
    if (head === 'locations' && slug) {
      const filter = posts.filters?.find(
        (candidate) =>
          candidate.type === 'relationship' && candidate.name === 'location',
      )
      if (filter?.type !== 'relationship') return null
      const location = await findBySlug(
        payload,
        filter.relationTo,
        slug,
        locale,
      )
      if (!location) return null
      return {
        key: 'location',
        page:
          localizeHref(
            siteLocaleCodesOf(payload),
            `/${filter.relationTo}/${slug}`,
            locale,
          ) ?? '/',
        query: postFilters({ location: [location.id] }),
        subject: location.name ?? location.title,
      }
    }
    // A kind's feed lives at its segment, as its section does.
    const byKind = postKindsOf(payload).find((kind) => kind.segment === head)
    if (byKind && !slug) {
      return {
        key: 'kind',
        page:
          localizeHref(siteLocaleCodesOf(payload), `/${head}`, locale) ?? '/',
        query: postFilters({ kind: [byKind.value] }),
        subject: `postKinds.${byKind.value}.title`,
      }
    }
    return null
  }

  /** Returns the rendered feed, with the site's name and the app's strings. */
  const feedResponse = async ({
    description,
    feed,
    locale,
    path,
    title,
  }: {
    description: string
    feed: ResolvedFeed
    locale: string
    /** The feed's own locale-prefixed path, for `rel="self"`. */
    path: string
    title: string
  }): Promise<Response> => {
    const payload = await getPayload()
    const items = await listingItems(payload, feed.query, { locale })
    const entries: FeedItem[] = items.flatMap((item) =>
      item.href
        ? [
            {
              date: item.date,
              id: new URL(item.href, payload.config.serverURL).toString(),
              link: new URL(item.href, payload.config.serverURL).toString(),
              summary: item.summary,
              title: item.title,
            },
          ]
        : [],
    )
    const xml = renderRss(
      {
        description,
        language: locale,
        link: new URL(feed.page, payload.config.serverURL).toString(),
        self: new URL(path, payload.config.serverURL).toString(),
        title,
      },
      entries,
    )
    return new Response(xml, {
      headers: {
        'Cache-Control': 'public, max-age=600',
        'Content-Type': 'application/rss+xml; charset=utf-8',
      },
    })
  }

  return { feedResponse, resolveFeed }
}
