import { unstable_cache } from 'next/cache.js'

import type { Payload } from 'payload'

import { getListingItems, type ListingQuery } from '../blocks/listing/items'
import { getListableRegistrations } from '../blocks/listing/registry'
import { getGlobalTag } from '../lib/get-global-tag'
import { LISTING_TAG } from '../lib/listing-tag'
import { getContentSlugMap } from '../options'
import { getSlug } from '../slugs'
import type { Header } from '../types'
import { CACHE_TTL_SECONDS } from './cache'
import { createGlobals } from './globals'

/** The most a panel's widget lists: a widget is a glance, not an index. */
const PANEL_WIDGET_LIMIT = 4

/**
 * Returns a reader of the header with its listing widgets resolved: a
 * listing block in a panel's widget slot is read here, on the server, and
 * handed to the panel as items, since the panel renders on the client.
 * Cached with the header under its tag and `CACHE_TTL_SECONDS`.
 */
export const createHeaderWidgets = (getPayload: () => Promise<Payload>) => {
  const { getCachedGlobal } = createGlobals(getPayload)

  const resolveWidgets = async (
    header: Header,
    locale: string,
  ): Promise<Header> => {
    const payload = await getPayload()
    const navItems = await Promise.all(
      (header.navItems ?? []).map(async (item) => {
        // The widget union is the app's; a listing is known by its slug, not
        // by the generated type, which may not list it.
        const widget = item.panel?.widget?.[0] as
          | (ListingQuery & { blockType: string })
          | undefined
        if (widget?.blockType !== 'listing') return item
        const read = await getListingItems(
          payload,
          {
            ...widget,
            limit: Math.min(
              widget.limit ?? PANEL_WIDGET_LIMIT,
              PANEL_WIDGET_LIMIT,
            ),
          },
          { locale },
        )
        // A selection is read whole, so the panel keeps its own measure.
        const items = read.slice(0, PANEL_WIDGET_LIMIT)
        const label =
          widget.populateBy === 'collection' && widget.collection
            ? getListableRegistrations(payload).find(
                (entry) => entry.collection === widget.collection,
              )?.label
            : undefined
        return {
          ...item,
          panel: { ...item.panel, widget: [{ ...widget, items, label }] },
        } as unknown as typeof item
      }),
    )
    return { ...header, navItems }
  }

  /**
   * Returns the header for a locale, its widgets resolved, cached under the
   * header's tag.
   */
  const getCachedHeader = (locale: string) => async (): Promise<Header> => {
    const slug = getSlug(getContentSlugMap(await getPayload()), 'header')
    return unstable_cache(
      async () =>
        // The Local API answers with the app's type for the global, a plain
        // object where it generated no types; the fallback says what is read.
        resolveWidgets(
          (await getCachedGlobal(slug, locale, 1)()) as Header,
          locale,
        ),
      ['header-with-widgets', slug, locale],
      {
        revalidate: CACHE_TTL_SECONDS,
        // Its widgets are listings: a published or withdrawn post reaches them.
        tags: [getGlobalTag(slug), LISTING_TAG],
      },
    )()
  }

  return { getCachedHeader, resolveWidgets }
}
