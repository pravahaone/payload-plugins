import type { Media } from '../../types'

/**
 * One thing a listing shows, whatever collection it came from: what the
 * registration's field map read off the document.
 * A view draws the parts it needs and ignores the rest.
 */
export type ListingItem = {
  collection: string
  coordinates?: { latitude: number; longitude: number }
  /** An ISO date. */
  date?: string
  /**
   * How much of `date` is known, where the collection keeps it: a month
   * or a year is stored as its first day, and printed as the period.
   * `circa` marks it approximate; `end`, at the same precision, makes it
   * a span.
   */
  dated?: { circa?: true; end?: string; precision: 'day' | 'month' | 'year' }
  /** Locale-prefixed and ready to navigate to; none where the item is not linked. */
  href?: string
  id: string
  image?: Media
  /** Draw the image from its generated sizes, never through the optimizer (`imagesFromSizes`). */
  imageFromSizes?: true
  /** Which kind it is, and the Lucide icon a map pins it with. */
  kind?: { icon?: string; value: string }
  /** Where the item is, by the name a reader knows: an event's venue. */
  location?: string
  schedule?: { end?: string; start: string }
  summary?: string
  /** The zone the item's days and times are written in, an IANA name; none is UTC's days. */
  timeZone?: string
  title: string
}

/** What a listing hands its view beside the items. */
export type ListingContext = {
  /**
   * For the map view: the base map's styles, the light one and the dark
   * where there is one, and where MapLibre's worker is served.
   */
  map?: { ask?: false; darkStyle?: string; style: string; workerUrl: string }
  /** Where the listed collection's calendar is subscribed to, where it has one. */
  subscribe?: string
}
