import type {
  Config,
  Labels,
  Payload,
  SanitizedConfig,
  SelectField,
  Where,
} from 'payload'

import { getContentRegistry } from '../../registry'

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

/** The field paths an item's parts are read from; a part left out is absent. */
type ListableFields = {
  title: string
  summary?: string
  /** An upload relationship, populated one level; `'.'` for the document. */
  image?: string
  date?: string
  /** A `dateWithPrecisionField`; `date` then names its `date`. */
  dated?: string
  /**
   * When the item is. `allDay` names a checkbox: the item is a day, or the
   * days from `start` to `end`, with no hours.
   */
  schedule?: { allDay?: string; end?: string; start: string }
  /** A group with `latitude` and `longitude`. */
  coordinates?: string
  /** The item's kind, which a map pins with its icon from `kinds`. */
  kind?: string
  /**
   * Where the item is: a path to a related document's name, read at depth
   * one (`location.name`), or several, the first that names something.
   */
  location?: string | readonly string[]
  /** A link for a collection without paths, as `readerLinkField` makes it. */
  readerLink?: string
  /** The item's IANA time zone, read at depth one; else the app's. */
  timezone?: string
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
      /** Whether descendants of the chosen one match too: a tree's parent. */
      nested?: boolean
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
 * A plugin's registration of a collection the listing block may show;
 * `label`, a group's heading, is a message key in the plugin's namespace.
 */
export type ListableEntry = {
  /** The field `href` reads a document's path from: `slug` by default. */
  addressField?: string
  collection: string
  fields: ListableFields
  filters?: readonly ListableFilter[]
  /** Returns a document's path; without it, items are listed, not linked. */
  href?: (
    locales: readonly string[],
    address: string,
    locale: string,
  ) => string | undefined
  label: string
  /**
   * Returns the calendar subscription link for the editor's `filters`; none
   * where no one feed holds what they choose.
   */
  calendarHref?: (
    locales: readonly string[],
    locale: string,
    filters?: Readonly<Record<string, unknown>>,
  ) => string | undefined
  /**
   * For a collection with a feed of its newest documents: the feed's segment
   * under `/feeds`, and the path of the section the feed follows.
   */
  feed?: { page: string; segment: string }
  /**
   * Whether pictures use Payload's generated sizes, not the image optimizer,
   * which fetches a picture without the reader's session.
   */
  imagesFromSizes?: true
  /** Returns the times a recurring document falls on in the window. */
  occurrences?: (
    document: Record<string, unknown>,
    window: { from: Date; until: Date },
  ) => readonly ListableOccurrence[]
  /** The kinds `fields.kind` holds, each with its Lucide icon. */
  kinds?: readonly { icon: string; value: string }[]
  /** Payload sort where the editor picks none: `-publishedAt`, `startTime`. */
  sort?: string
  /** A condition every listing of the collection carries. */
  where?: Where
}

/** A variant of a view, and the item counts it lays out well (none: any). */
export type ListingVariant = {
  counts?: readonly number[]
  label: PanelLabel
  name: string
}

/** Registers listable collections; registering one again replaces it. */
export const registerListable = (
  config: Config,
  entries: readonly ListableEntry[],
): Config => {
  const { listable } = getContentRegistry(config)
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
  const { listable } = getContentRegistry(config)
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
export const getListableRegistrations = (
  source: Config | Payload | SanitizedConfig,
): readonly ListableEntry[] => [...getContentRegistry(source).listable.values()]

/** Returns the registration for one collection, or undefined. */
export const getListableEntry = (
  source: Config | Payload | SanitizedConfig,
  collection: string,
): ListableEntry | undefined =>
  getContentRegistry(source).listable.get(collection)

/**
 * Registers the variants of a view by name, for the block's schema. A name
 * registered again replaces the earlier.
 */
export const registerListingVariants = (
  config: Config,
  view: ListingView,
  variants: readonly ListingVariant[],
): Config => {
  const { listingVariants } = getContentRegistry(config)
  const known = listingVariants.get(view) ?? []
  for (const variant of variants) {
    const at = known.findIndex(({ name }) => name === variant.name)
    if (at === -1) known.push(variant)
    else known[at] = variant
  }
  listingVariants.set(view, known)
  return config
}

/** Returns the variants of a view, in registration order. */
export const getListingVariants = (
  source: Config | Payload | SanitizedConfig,
  view: string,
): readonly ListingVariant[] =>
  getContentRegistry(source).listingVariants.get(view) ?? []

/** Returns whether a collection's items carry `part`. */
const hasPart = (
  entry: Pick<ListableEntry, 'fields' | 'occurrences'>,
  part: ItemPart,
): boolean =>
  entry.fields[part] !== undefined ||
  (part === 'schedule' && entry.occurrences !== undefined)

/**
 * Returns the views a collection is offered: those whose parts its items
 * carry and that have a variant registered.
 */
export const getOfferedViews = (
  source: Config | Payload | SanitizedConfig,
  entry: Pick<ListableEntry, 'fields' | 'occurrences'>,
): ListingView[] =>
  (Object.keys(LISTING_VIEWS) as ListingView[]).filter(
    (view) =>
      getListingVariants(source, view).length > 0 &&
      LISTING_VIEWS[view].every((part) => hasPart(entry, part)),
  )
