import { unstable_cache } from 'next/cache.js'

import type { CollectionSlug, Payload, TypedLocale, Where } from 'payload'

import { getListableRegistrations } from '@pravahaone/payload-content/registries'
import { getCollectionListingItems } from '@pravahaone/payload-content/server/listing'
import { getPostalRegion } from '@pravahaone/payload-fields/address'

import { LOCATIONS_TAG } from '../lib/locations-tag'
import { LOCATION_SEGMENT } from '../lib/routes'
import { buildVCard, buildVCardFilename } from '../lib/vcard'
import { getLocationOptions, getLocationPagesMode } from '../options'
import { LOCATIONS_SLUG } from '../slugs'
import type { Location, RelatedDocuments } from '../types'

export type LocationLink = {
  /**
   * Whether the location has a page at `/locations/<slug>`: always when
   * `pages` is `'module'`, and with `'tree'` once an editor has published
   * one there. Without one, the location is named and not linked.
   */
  hasPage: boolean
  locality?: string
  name: string
  /** The state as the post writes it: a listed code becomes its name. */
  region?: string
  slug: string
}

/**
 * How long the footer's list may outlive a write made with no server
 * running (the seed, a direct database edit), which has nothing to
 * revalidate through. Every write from the admin panel clears the tag at
 * once.
 */
const CACHE_TTL_SECONDS = 60 * 60

/** Returns whether a location has both a slug and a name. */
const isSlugged = <T extends { name?: null | string; slug?: null | string }>(
  doc: T,
): doc is T & { name: string; slug: string } =>
  Boolean(doc.slug) && Boolean(doc.name)

/**
 * Returns the plugin's server-side readers, bound to the app's Payload
 * instance. Every reader sees active locations only: an inactive location
 * has no page, no footer link and no vCard, rather than a page that says it
 * is closed.
 */
export const createLocationServer = (getPayload: () => Promise<Payload>) => {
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
    // The Local API answers with the app's type for the collection, or a
    // plain object where the app generated no types; the fallback type says
    // what is read.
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
        hasPage: withPage.has(slug),
        locality: address?.locality || undefined,
        name,
        region: (address && getPostalRegion(address)) || undefined,
        slug,
      }
    })
  }

  /**
   * Returns which of these locations have a landing page: every one when
   * `pages` is `'module'`; with `'tree'`, those with a published page at
   * `locations/<slug>`, read with a visitor's access and the app's fallback
   * language.
   */
  const landingPages = async (
    payload: Payload,
    slugs: string[],
    locale: string,
  ): Promise<Set<string>> => {
    if (getLocationPagesMode(payload) !== 'tree') return new Set(slugs)
    const PAGES = getLocationOptions(payload).slugMap.pages as CollectionSlug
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

  /** Returns the slugs of every active location, for static generation. */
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

  /**
   * Returns the active location with this slug, its hero image populated, or
   * null.
   */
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
   * Returns the published documents that name the location, one group per
   * collection registered for listings with a location filter, in
   * registration order, each with its registration's label (a message key).
   * Empty groups are left out. A group lists at most 50 items; its
   * `totalDocs` counts every document the visitor may read that names the
   * location.
   */
  const getRelatedDocuments = async (
    location: Pick<Location, 'id'>,
    locale: string,
  ): Promise<RelatedDocuments[]> => {
    const payload = await getPayload()
    const related = getListableRegistrations(payload).flatMap((entry) => {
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
          getCollectionListingItems(payload, entry, {
            limit: 50,
            locale,
            where,
          }),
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
        'Content-Disposition': `attachment; filename="${buildVCardFilename(location.name)}"`,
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
