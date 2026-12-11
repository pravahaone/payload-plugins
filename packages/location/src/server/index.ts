import { unstable_cache } from 'next/cache'

import type { CollectionSlug, Payload, TypedLocale, Where } from 'payload'

import { listableOf } from '@pravahaone/payload-content/registries'
import { listingItemsOf } from '@pravahaone/payload-content/server/listing'

import { LOCATIONS_TAG } from '../lib/locations-tag'
import { LOCATION_SEGMENT } from '../lib/routes'
import { buildVCard, vCardFilename } from '../lib/vcard'
import { locationOptions, locationPagesMode } from '../options'
import { LOCATIONS_SLUG } from '../slugs'
import type { Location, RelatedDocuments } from '../types'

export type LocationLink = {
  city?: string
  /**
   * Whether the location has a page at `/locations/<slug>`: always in
   * `module` mode; in `tree` mode once an editor has published one there. Without one it is named and not linked.
   */
  hasPage: boolean
  name: string
  slug: string
  state?: string
}

/**
 * How long the footer's list may outlive a write made with no server
 * running (the seed, a direct database edit), which has nothing to
 * revalidate through. Every write from the admin busts the tag at once.
 */
const CACHE_TTL_SECONDS = 60 * 60

/** Whether a field is the module's `location` relationship. */
const isSlugged = <T extends { name?: null | string; slug?: null | string }>(
  doc: T,
): doc is T & { name: string; slug: string } =>
  Boolean(doc.slug) && Boolean(doc.name)

/**
 * The module's server-side data access, bound once to the site's
 * Payload instance. Every reader sees active locations only: an inactive
 * location has no page, no footer link and no card, rather than a page
 * that says it is inactive.
 */
export const locationServer = (getPayload: () => Promise<Payload>) => {
  const getLocations = async (locale: string): Promise<LocationLink[]> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: LOCATIONS_SLUG,
      depth: 0,
      limit: 0,
      locale: locale as TypedLocale,
      pagination: false,
      select: { address: true, name: true, slug: true },
      // The order editors set by dragging in the admin list.
      sort: '_order',
      where: { active: { equals: true } },
      overrideAccess: true,
    })
    // The Local API answers with the site's type for the collection: the
    // module's where the site generated types, a plain object where it
    // did not; the fallback says what is read.
    const slugged = (
      result.docs as Pick<Location, 'address' | 'name' | 'slug'>[]
    ).filter(isSlugged)
    const withPage = await landingPages(
      payload,
      slugged.map(({ slug }) => slug),
      locale,
    )
    return slugged.map(({ address, name, slug }) => {
      return {
        city: address?.city || undefined,
        hasPage: withPage.has(slug),
        name,
        slug,
        state: address?.state || undefined,
      }
    })
  }

  /**
   * Which of these locations have a landing page: every one in `module`
   * mode; in `tree` mode, those with a published page at
   * `locations/<slug>` (the slug is held to the location's), read as a
   * visitor reads, with the app's fallback language.
   */
  const landingPages = async (
    payload: Payload,
    slugs: string[],
    locale: string,
  ): Promise<Set<string>> => {
    if (locationPagesMode(payload) !== 'tree') return new Set(slugs)
    const PAGES = locationOptions(payload).slugs.pages as CollectionSlug
    if (!payload.collections[PAGES] || slugs.length === 0) return new Set()
    const paths = slugs.map((slug) => `${LOCATION_SEGMENT}/${slug}`)
    const pages = await payload.find({
      collection: PAGES,
      depth: 0,
      draft: false,
      limit: slugs.length,
      locale: locale as TypedLocale,
      overrideAccess: false,
      pagination: false,
      select: { path: true } as never,
      where: { path: { in: paths } },
    })
    return new Set(
      (pages.docs as { path?: null | string }[]).flatMap(({ path }) =>
        path ? [path.slice(LOCATION_SEGMENT.length + 1)] : [],
      ),
    )
  }

  /** The slugs of every active location, for static generation. */
  const getActiveLocationSlugs = async (): Promise<string[]> => {
    const payload = await getPayload()
    const result = await payload.find({
      collection: LOCATIONS_SLUG,
      depth: 0,
      limit: 0,
      overrideAccess: false,
      pagination: false,
      select: { slug: true },
      where: { active: { equals: true } },
    })
    return result.docs
      .map(({ slug }) => slug)
      .filter((slug): slug is string => Boolean(slug))
  }

  /** One active location by slug, with its hero image resolved, or nothing. */
  const getLocationBySlug = async ({
    locale,
    slug,
  }: {
    locale: string
    slug: string
  }): Promise<Location | null> => {
    const payload = await getPayload()
    const result = await payload.findOne({
      collection: LOCATIONS_SLUG,
      locale: locale as TypedLocale,
      overrideAccess: false,
      where: {
        active: { equals: true },
        slug: { equals: slug },
      },
    })
    return result as Location | null
  }

  /**
   * The published documents that name the location, one group per
   * listable collection an editor may narrow by location, in registration order: the registration is where an
   * item's title and site path come from, and a collection nobody
   * registered (a room, say) has no page to link to. Each group carries
   * the registration's label, a message key the page translates; empty
   * groups are left out. A group lists at most 50 items; its `totalDocs`
   * counts every document the visitor may read that names the location,
   * so above 50 there are more than the group lists.
   */
  const getRelatedDocuments = async (
    location: Pick<Location, 'id'>,
    locale: string,
  ): Promise<RelatedDocuments[]> => {
    const payload = await getPayload()
    const related = listableOf(payload).flatMap((entry) => {
      const filter = entry.filters?.find(
        (candidate) =>
          candidate.type === 'relationship' &&
          candidate.relationTo === LOCATIONS_SLUG,
      )
      return filter ? [{ entry, field: filter.field ?? filter.name }] : []
    })
    const groups = await Promise.all(
      related.map(async ({ entry, field }) => {
        const where: Where = { [field]: { equals: location.id } }
        const [items, { totalDocs }] = await Promise.all([
          listingItemsOf(payload, entry, { limit: 50, locale, where }),
          payload.count({
            collection: entry.collection as CollectionSlug,
            locale: locale as TypedLocale,
            overrideAccess: false,
            where: entry.where ? { and: [entry.where, where] } : where,
          }),
        ])
        return {
          collection: entry.collection,
          items: items.flatMap(({ href, title }) =>
            href ? [{ href, title }] : [],
          ),
          label: entry.label,
          totalDocs,
        }
      }),
    )
    return groups.filter((group) => group.items.length > 0)
  }

  /**
   * Returns the "Save to Contacts" download for one location: a `.vcf`
   * attachment, or a 404 where no active location has the slug.
   */
  const vCardResponse = async ({
    locale,
    pageUrl,
    slug,
  }: {
    locale: string
    /** The absolute URL of the location's page, written into the card. */
    pageUrl: string
    slug: string
  }): Promise<Response> => {
    const location = await getLocationBySlug({ locale, slug })
    if (!location) return new Response('Not found', { status: 404 })

    return new Response(buildVCard({ ...location, url: pageUrl }), {
      headers: {
        'Content-Disposition': `attachment; filename="${vCardFilename(location.name)}"`,
        'Content-Type': 'text/vcard;charset=utf-8',
      },
    })
  }

  return {
    getActiveLocationSlugs,
    /** Returns the footer's list in one locale, read now, not cached. */
    getLocations,
    /**
     * Returns a reader of the footer's list in one locale, cached for an hour
     * under the `locations` tag.
     */
    getCachedLocations: (locale: string) =>
      unstable_cache(async () => getLocations(locale), ['locations', locale], {
        revalidate: CACHE_TTL_SECONDS,
        tags: [LOCATIONS_TAG],
      }),
    getLocationBySlug,
    getRelatedDocuments,
    vCardResponse,
  }
}
