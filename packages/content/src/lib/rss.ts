import { Feed } from 'feed'

/** One entry of a feed: what a reader shows for it. */
export type FeedItem = {
  /** An ISO date; the item's `pubDate`. */
  date?: string
  /** A stable identity; the absolute link where nothing better is known. */
  id: string
  /** Absolute. */
  link: string
  summary?: string
  title: string
}

/** What a feed says of itself. */
export type FeedChannel = {
  description: string
  /** The BCP 47 code of the language the feed is in. */
  language: string
  /** Absolute; the page the feed is of. */
  link: string
  /** Absolute; the feed's own address, for `atom:link rel="self"`. */
  self: string
  title: string
}

/**
 * Renders the channel and its items as RSS 2.0, one `<item>` per document,
 * through the `feed` library, which wraps text in CDATA and sanitizes
 * links; `lastBuildDate` is the newest item's date, or now.
 */
export const renderRss = (
  channel: FeedChannel,
  items: readonly FeedItem[],
): string => {
  const latest = items
    .map((item) => item.date)
    .filter((date): date is string => Boolean(date))
    .sort()
    .at(-1)
  const feed = new Feed({
    copyright: '',
    description: channel.description,
    feed: channel.self,
    id: channel.link,
    language: channel.language,
    link: channel.link,
    title: channel.title,
    updated: latest ? new Date(latest) : undefined,
  })
  for (const item of items) {
    feed.addItem({
      // An item whose identity is its address is a permalink; any other
      // identity is a plain `guid`. Undated items carry no `pubDate`: the
      // library writes one only when a date is there, whatever its type says.
      date: (item.date ? new Date(item.date) : undefined) as Date,
      description: item.summary,
      guid: item.id === item.link ? undefined : item.id,
      link: item.link,
      title: item.title,
    })
  }
  return feed.rss2()
}
