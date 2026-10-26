import { extractPlainText, localizeHref } from '@pravahaone/payload-content/lib'
import type {
  ListableEntry,
  SearchableEntry,
} from '@pravahaone/payload-content/registries'

import { LOCATION_FILTER } from './fields/location-field'
import { occurrencesOf } from './lib/occurrences'
import { locationSitePath } from './lib/routes'
import { timeZoneOf } from './lib/time-zone'
import { ACTIVITIES_SLUG, LOCATIONS_SLUG } from './slugs'

/**
 * What the site's search covers of this module where it renders the
 * landing pages (`module` mode): the active locations by name, indexing
 * the description. A location does not publish; being active is what
 * gives it a page, so an inactive one is left out of the palette, the
 * sitemap and the cards, and its index row has no address. In `tree` mode
 * a location's page is an editor's page, found as a page.
 */
export const LOCATION_SEARCHABLE: readonly SearchableEntry[] = [
  {
    collection: LOCATIONS_SLUG,
    href: (locales, slug, locale) =>
      slug ? localizeHref(locales, locationSitePath(slug), locale) : undefined,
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
 * What the listing block may show of this module:
 * the activities, narrowed by their location, each laid out on the times
 * it falls on in its location's zone, as the schedule and the calendar
 * draw them, at the active locations only. Listed, and not linked: an
 * activity has no page of its own.
 */
export const LOCATION_LISTABLE: readonly ListableEntry[] = [
  {
    collection: ACTIVITIES_SLUG,
    fields: {
      location: 'location.name',
      summary: 'description',
      timeZone: 'location.timeZone',
      title: 'name',
    },
    filters: [LOCATION_FILTER],
    label: 'location.listing.activities',
    occurrences: (document, window) =>
      occurrencesOf(document, window, timeZoneOf(document.location)),
    sort: 'name',
    // A location that is not active has no page, and nothing listed under it.
    where: { 'location.active': { equals: true } },
  },
]
