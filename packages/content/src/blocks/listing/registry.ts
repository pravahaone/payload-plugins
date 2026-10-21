import type {
  Config,
  Labels,
  Payload,
  SanitizedConfig,
  SelectField,
  Where,
} from 'payload'

import { contentRegistry } from '../../registry'

/** A label the panel shows: a string, or a translation of the panel's own. */
export type PanelLabel = Labels['singular']

/** What a listed item may carry beyond its title and link. */
export type ItemPart =
  | 'coordinates'
  | 'date'
  | 'image'
  | 'location'
  | 'schedule'
  | 'summary'

/**
 * The views the listing block offers, each with the parts of an item it cannot
 * draw without; a view is offered only where a variant of it is registered.
 */
export const LISTING_VIEWS = {
  list: [],
  cards: [],
  timeline: ['date'],
  schedule: ['schedule'],
  calendar: ['schedule'],
  gallery: ['image'],
  map: ['coordinates'],
  carousel: ['image'],
} as const satisfies Record<string, readonly ItemPart[]>
/** One of the listing block's views. */
export type ListingView = keyof typeof LISTING_VIEWS

/** Where an item's parts are read from, as field paths; a part left out is one the collection lacks. */
type ListableFields = {
  title: string
  summary?: string
  /** An upload relationship, populated one level; `'.'` where the documents are themselves the pictures. */
  image?: string
  date?: string
  /** A date with its precision, as `dateWithPrecisionField` makes it; `date` names its `date`. */
  dated?: string
  schedule?: { end?: string; start: string }
  /** A group with `latitude` and `longitude`. */
  coordinates?: string
  /** The item's kind as a stored value, which a map pins with its icon from `kinds`. */
  kind?: string
  /** Where the item is: a path to a related document's name, read at depth one (`location.name`). */
  location?: string
  /** Where a reader goes from a collection without an address, as `readerLinkField` makes it. */
  readerLink?: string
  /**
   * A path to the IANA zone the item's times are written in, read at depth one
   * (`location.timeZone`); without one, or where it is empty, the site's.
   */
  timeZone?: string
}

/** One time a recurring document falls on, as `occurrences` answers it. */
export type ListableOccurrence = { end?: string; start: string }

/**
 * A field an editor may narrow a listing by, a relationship or a select;
 * `field` is the query's path where it is not `name`. A date window is never
 * declared.
 */
export type ListableFilter =
  | {
      hasMany?: boolean
      field?: string
      label: PanelLabel
      name: string
      relationTo: string
      type: 'relationship'
    }
  | {
      field?: string
      label: PanelLabel
      name: string
      options: SelectField['options']
      type: 'select'
    }

/**
 * What a module says about a collection the listing block may show. `label`
 * is a next-intl key in the owning module's namespace, a group's heading.
 */
export type ListableEntry = {
  /** The field a document's address is read from for `href`: `slug` unless said, a tree's stored path. */
  addressField?: string
  collection: string
  fields: ListableFields
  filters?: readonly ListableFilter[]
  /** The site path of a document; a collection without one is listed and not linked. */
  href?: (
    locales: readonly string[],
    address: string,
    locale: string,
  ) => string | undefined
  label: string
  /** The locale-prefixed calendar subscription for the editor's `filters`, offered beneath the calendar view. */
  calendarHref?: (
    locales: readonly string[],
    locale: string,
    filters?: Readonly<Record<string, unknown>>,
  ) => string
  /**
   * For a collection with a feed of its newest documents: the feed's segment
   * under `/feeds`, and the site path of the section the feed follows.
   */
  feed?: { page: string; segment: string }
  /**
   * Pictures are drawn from Payload's generated sizes, never the image
   * optimizer, which fetches a walled picture without the reader's session.
   */
  imagesFromSizes?: true
  /** For a collection whose documents recur: the instants one falls on in the window, each an item. */
  occurrences?: (
    document: Record<string, unknown>,
    window: { from: Date; until: Date },
  ) => readonly ListableOccurrence[]
  /** The kinds `fields.kind` holds, each with the Lucide icon it is shown with. */
  kinds?: readonly { icon: string; value: string }[]
  /** Payload sort where the editor picks none: `-publishedAt`, `startTime`. */
  sort?: string
  /** A condition every listing of the collection carries. */
  where?: Where
}

/** A look of a view, and the item counts it lays out well; none means any. */
export type ListingVariant = {
  counts?: readonly number[]
  label: PanelLabel
  name: string
}

/** Declare collections the listing block may show; a later registration for a collection replaces the earlier. */
export const registerListable = (
  config: Config,
  entries: readonly ListableEntry[],
): Config => {
  const { listable } = contentRegistry(config)
  for (const entry of entries) listable.set(entry.collection, entry)
  return config
}

/**
 * Adds filters to a collection another plugin registered, as a copy of its
 * entry, since registrations are constants shared across configs; does
 * nothing for a collection nobody registered.
 */
export const addListableFilters = (
  config: Config,
  collection: string,
  filters: readonly ListableFilter[],
): Config => {
  const { listable } = contentRegistry(config)
  const entry = listable.get(collection)
  if (entry) {
    listable.set(collection, {
      ...entry,
      filters: [...(entry.filters ?? []), ...filters],
    })
  }
  return config
}

/** Returns every registered collection, in registration order. */
export const listableOf = (
  source: Config | Payload | SanitizedConfig,
): readonly ListableEntry[] => [...contentRegistry(source).listable.values()]

/** The registration for one collection, or undefined when it is not listable. */
export const listableEntry = (
  source: Config | Payload | SanitizedConfig,
  collection: string,
): ListableEntry | undefined => contentRegistry(source).listable.get(collection)

/**
 * Register the looks of a view by name, for the block's schema; the component
 * that draws one sits beside the block renderers. A name registered again
 * replaces the earlier.
 */
export const registerListingVariants = (
  config: Config,
  view: ListingView,
  variants: readonly ListingVariant[],
): Config => {
  const { listingVariants } = contentRegistry(config)
  const known = listingVariants.get(view) ?? []
  for (const variant of variants) {
    const at = known.findIndex(({ name }) => name === variant.name)
    if (at === -1) known.push(variant)
    else known[at] = variant
  }
  listingVariants.set(view, known)
  return config
}

/** The variants of a view, in registration order; none where it has none. */
export const listingVariantsOf = (
  source: Config | Payload | SanitizedConfig,
  view: string,
): readonly ListingVariant[] =>
  contentRegistry(source).listingVariants.get(view) ?? []

/** Whether the collection's items carry a part; a recurring collection's carry a schedule. */
const hasPart = (
  entry: Pick<ListableEntry, 'fields' | 'occurrences'>,
  part: ItemPart,
): boolean =>
  entry.fields[part] !== undefined ||
  (part === 'schedule' && entry.occurrences !== undefined)

/** The views a collection is offered: those whose parts its items carry and that have a variant registered. */
export const viewsFor = (
  source: Config | Payload | SanitizedConfig,
  entry: Pick<ListableEntry, 'fields' | 'occurrences'>,
): ListingView[] =>
  (Object.keys(LISTING_VIEWS) as ListingView[]).filter(
    (view) =>
      listingVariantsOf(source, view).length > 0 &&
      LISTING_VIEWS[view].every((part) => hasPart(entry, part)),
  )
