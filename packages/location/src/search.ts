import { extractPlainText, localizeHref } from '@pravahaone/payload-content/lib'
import type {
  ListableEntry,
  SearchableEntry,
} from '@pravahaone/payload-content/registries'

import { LOCATION_FILTER } from './fields/location-field'
import { getOccurrences } from './lib/occurrences'
import { buildLocationSitePath } from './lib/routes'
import { getLocationTimezone } from './lib/time-zone'
import { ACTIVITIES_SLUG, LOCATIONS_SLUG } from './slugs'

/**
 * The plugin's entry in the content plugin's search registry, registered
 * when `pages` is `'module'`: the active locations by name, with their
 * descriptions indexed. A location has no drafts; being active is what gives
 * it a page, so an inactive one is left out of search and the sitemap, and
 * its index row has no link.
 */
export const LOCATION_SEARCHABLE: readonly SearchableEntry[] = [
  {
    collection: LOCATIONS_SLUG,
    href: (locales, slug, locale) =>
      slug
        ? localizeHref(locales, buildLocationSitePath(slug), locale)
        : undefined,
    label: 'location.search.group',
    priority: 12,
    publicWhere: { active: { equals: true } },
    titleField: 'name',
    toRow: (document) => ({
      bodyText: extractPlainText(document.description),
      slug:
        document.active && typeof document.slug === 'string'
          ? document.slug
          : '',
      title: typeof document.name === 'string' ? document.name : '',
    }),
  },
]

/**
 * The plugin's entry in the content plugin's listing registry: the
 * activities at active locations, which a listing may narrow by location,
 * each placed on the times it falls on in its location's time zone, with how
 * it is attended as its kind. They are listed and not linked: an activity
 * has no page of its own.
 */
export const LOCATION_LISTABLE: readonly ListableEntry[] = [
  {
    collection: ACTIVITIES_SLUG,
    fields: {
      kind: 'attendance',
      location: 'location.name',
      summary: 'description',
      timezone: 'location.timezone',
      title: 'name',
    },
    filters: [LOCATION_FILTER],
    label: 'location.listing.activities',
    occurrences: (document, window) =>
      getOccurrences(document, window, getLocationTimezone(document.location)),
    sort: 'name',
    // A location that is not active has no page, and nothing listed under it.
    where: { 'location.active': { equals: true } },
  },
]
