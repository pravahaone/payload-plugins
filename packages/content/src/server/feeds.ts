import type { Payload, TypedLocale } from 'payload'

import { getSiteLocaleCodes } from '@pravahaone/shared/payload'

import { getFilterGroupName } from '../blocks/listing/get-filter-group-name'
import { getListingItems, type ListingQuery } from '../blocks/listing/items'
import { getListableRegistrations } from '../blocks/listing/registry'
import { getPostKinds } from '../collections/posts/kinds'
import { localizeHref } from '../lib/localize-href'
import { renderRss, type FeedItem } from '../lib/rss'
import { getContentSlugMap } from '../options'
import { getSlug } from '../slugs'

/** The path every feed is under, reserved by the plugin. */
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
   * plugin's namespace; for a section, the registration's label, a key from
   * the root.
   */
  subject?: string
  /** The page the feed is of, locale-prefixed. */
  page: string
}

/** Returns a feed's path: `/en/feeds/posts`, `/en/feeds/tags/<slug>`. */
export const buildFeedPath = (locale: string, ...segments: string[]): string =>
  `/${locale}/${FEEDS_SEGMENT}/${segments.join('/')}`

/** Returns a tag and every tag beneath it, by id; the tree is read whole. */
const tagWithDescendants = async (
  payload: Payload,
  id: string,
): Promise<string[]> => {
  const ids = [id]
  let frontier = [id]
  while (frontier.length > 0) {
    const children = await payload.find({
      collection: getSlug(getContentSlugMap(payload), 'tags'),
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

/** Returns the published document at a slug, as a visitor reads it, or null. */
const getDocumentBySlug = async (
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
  const result = await payload.findOne({
    collection: collection as never,
    depth: 0,
    locale: locale as TypedLocale,
    overrideAccess: false,
    where: { slug: { equals: slug } },
  })
  return result as never
}

export const createFeeds = (getPayload: () => Promise<Payload>) => {
  /**
   * Returns what a feed path names, or null: `posts` (every post), a kind's
   * segment (`articles`), `tags/<slug>` (the tag and every tag beneath it),
   * `locations/<slug>` (posts that name it, where posts have a `location`),
   * and the segment a listable registration names as its `feed`. Every feed
   * is a listing a visitor may read.
   */
  const resolveFeed = async (
    segments: readonly string[],
    locale: string,
  ): Promise<null | ResolvedFeed> => {
    const payload = await getPayload()
    const slugs = getContentSlugMap(payload)
    const entries = getListableRegistrations(payload)
    const posts = entries.find((entry) => entry.collection === slugs.posts)
    const [head, slug] = segments
    if (!head) return null
    if (head === 'posts' && !slug && posts) {
      return {
        key: 'posts',
        page:
          localizeHref(getSiteLocaleCodes(payload), '/posts', locale) ?? '/',
        query: {
          collection: slugs.posts,
          limit: FEED_LIMIT,
          sort: 'newest',
          populateBy: 'collection',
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
          localizeHref(
            getSiteLocaleCodes(payload),
            section.feed.page,
            locale,
          ) ?? '/',
        query: {
          collection: section.collection,
          limit: FEED_LIMIT,
          sort: 'newest',
          populateBy: 'collection',
        },
        subject: section.label,
      }
    }
    if (!posts) return null
    const postFilters = (filters: Record<string, unknown>): ListingQuery => ({
      collection: slugs.posts,
      filters: { [getFilterGroupName(slugs.posts)]: filters },
      limit: FEED_LIMIT,
      sort: 'newest',
      populateBy: 'collection',
    })
    if (head === 'tags' && slug) {
      const tag = await getDocumentBySlug(payload, slugs.tags, slug, locale)
      if (!tag) return null
      return {
        key: 'tag',
        page:
          localizeHref(getSiteLocaleCodes(payload), '/posts', locale) ?? '/',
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
      const location = await getDocumentBySlug(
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
            getSiteLocaleCodes(payload),
            `/${filter.relationTo}/${slug}`,
            locale,
          ) ?? '/',
        query: postFilters({ location: [location.id] }),
        subject: location.name ?? location.title,
      }
    }
    // A kind's feed lives at its segment, as its section does.
    const byKind = getPostKinds(payload).find((kind) => kind.segment === head)
    if (byKind && !slug) {
      return {
        key: 'kind',
        page:
          localizeHref(getSiteLocaleCodes(payload), `/${head}`, locale) ?? '/',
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
    const items = await getListingItems(payload, feed.query, { locale })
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
