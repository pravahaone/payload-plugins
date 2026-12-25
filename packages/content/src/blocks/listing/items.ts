import type { Payload, Sort, TypedLocale, Where } from 'payload'

import { getId, getSiteTimezone } from '@pravahaone/shared'
import { getDayInZone, getInstantInZone } from '@pravahaone/shared/zones'

import { CONTENT_REGISTRY_KEY, type ContentRegistry } from '../../registry'
import { getContentSlugMapFromConfig } from '../../slugs'
import { getKeptBaseMap } from './base-map'
import { getFilterGroupName } from './get-filter-group-name'
import type { ListingContext, ListingItem } from './listing-types'
import type { ListableEntry } from './registry'

// Nothing here may load Payload at runtime: a client component's bundle may
// import this file. The registry and locales are read off the config.

/** Returns the listable registry the plugins left on the config. */
const getContentRegistry = (payload: Payload): ContentRegistry => {
  const registry = payload.config.custom?.[CONTENT_REGISTRY_KEY] as
    | ContentRegistry
    | undefined
  if (!registry) throw new Error('content: nothing is registered as listable.')
  return registry
}

/**
 * Returns the registration for one collection, or undefined when it is not
 * listable.
 */
const getListableEntry = (
  payload: Payload,
  collection: string,
): ListableEntry | undefined =>
  getContentRegistry(payload).listable.get(collection)

// Not `@pravahaone/shared/payload`'s, which imports `payload`: a browser
// bundle may load this file.
const getLocales = (payload: Payload): readonly string[] =>
  payload.config.localization ? payload.config.localization.localeCodes : ['en']

/** A document as the registry's field map reads it. */
type Document = Record<string, unknown>

/** Returns the value at a dotted path, or undefined. */
const at = (document: unknown, path: string): unknown =>
  path
    .split('.')
    .reduce<unknown>(
      (value, key) =>
        value && typeof value === 'object'
          ? (value as Document)[key]
          : undefined,
      document,
    )

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined

/**
 * Returns whether a stored date is a day: Payload keeps a date picked with
 * no time at 12:00 UTC.
 */
const isDay = (iso: string | undefined): boolean =>
  Boolean(iso?.endsWith('T12:00:00.000Z'))

/** The image path of a document that is itself the picture (album photos). */
const WHOLE_DOCUMENT = '.'

/**
 * Returns what the listing selects of a document: the first segment of
 * every path the field map names. Undefined, so everything, where the
 * document is itself the picture, whose file fields an image needs.
 */
const buildSelect = (
  entry: ListableEntry,
): Record<string, true> | undefined => {
  if (entry.fields.image === WHOLE_DOCUMENT) return undefined
  const paths = [
    entry.addressField ?? 'slug',
    entry.fields.title,
    entry.fields.summary,
    entry.fields.image,
    entry.fields.date,
    entry.fields.dated,
    entry.fields.schedule?.allDay,
    entry.fields.schedule?.start,
    entry.fields.schedule?.end,
    entry.fields.coordinates,
    entry.fields.kind,
    ...[entry.fields.location ?? []].flat(),
    entry.fields.readerLink,
    entry.fields.timezone,
  ]
  return Object.fromEntries(
    paths.flatMap((path) => (path ? [[path.split('.')[0]!, true]] : [])),
  )
}

/** Returns where a record without a path links to, from its `link` group. */
const readerHref = (
  link: unknown,
  pages: ListableEntry | undefined,
  locales: readonly string[],
  locale: string,
): string | undefined => {
  if (!link || typeof link !== 'object') return undefined
  const { page, type, url } = link as {
    page?: unknown
    type?: unknown
    url?: unknown
  }
  if (type === 'url') return text(url)
  if (type === 'page' && pages?.href && page && typeof page === 'object') {
    const address = text(at(page, pages.addressField ?? 'slug'))
    return address ? pages.href(locales, address, locale) : undefined
  }
  return undefined
}

/** Returns the item's kind, with the icon its registration gives it. */
const getItemKind = (
  entry: ListableEntry,
  document: Document,
): ListingItem['kind'] => {
  const value = entry.fields.kind
    ? text(at(document, entry.fields.kind))
    : undefined
  if (!value) return undefined
  const icon = entry.kinds?.find((kind) => kind.value === value)?.icon
  return { ...(icon ? { icon } : {}), value }
}

/**
 * Returns one document as an item, read through its registration;
 * undefined where it has no title, which a view cannot draw.
 */
export const toListingItem = (
  payload: Payload,
  entry: ListableEntry,
  document: Document,
  locale: string,
): ListingItem | undefined => {
  const title = text(at(document, entry.fields.title))
  const id = getId(document.id)?.toString()
  if (!title || !id) return undefined
  const locales = getLocales(payload)
  const address = text(at(document, entry.addressField ?? 'slug'))
  const href = entry.href
    ? address
      ? entry.href(locales, address, locale)
      : undefined
    : entry.fields.readerLink
      ? readerHref(
          at(document, entry.fields.readerLink),
          getListableEntry(
            payload,
            getContentSlugMapFromConfig(payload.config).pages,
          ),
          locales,
          locale,
        )
      : undefined
  const image =
    entry.fields.image === WHOLE_DOCUMENT
      ? document
      : entry.fields.image
        ? at(document, entry.fields.image)
        : undefined
  const start = entry.fields.schedule
    ? text(at(document, entry.fields.schedule.start))
    : undefined
  const dated = entry.fields.dated
    ? (at(document, entry.fields.dated) as
        | { circa?: unknown; end?: unknown; precision?: unknown }
        | undefined)
    : undefined
  const coordinates = entry.fields.coordinates
    ? (at(document, entry.fields.coordinates) as
        | { latitude?: unknown; longitude?: unknown }
        | undefined)
    : undefined
  return {
    collection: entry.collection,
    coordinates:
      typeof coordinates?.latitude === 'number' &&
      typeof coordinates?.longitude === 'number'
        ? { latitude: coordinates.latitude, longitude: coordinates.longitude }
        : undefined,
    date: entry.fields.date ? text(at(document, entry.fields.date)) : undefined,
    dated:
      dated &&
      (dated.precision === 'day' ||
        dated.precision === 'month' ||
        dated.precision === 'year')
        ? {
            ...(dated.circa === true ? { circa: true as const } : {}),
            ...(text(dated.end) ? { end: text(dated.end) } : {}),
            precision: dated.precision,
          }
        : undefined,
    href,
    id,
    image:
      image && typeof image === 'object'
        ? (image as ListingItem['image'])
        : undefined,
    ...(entry.imagesFromSizes ? { imageFromSizes: true as const } : {}),
    kind: getItemKind(entry, document),
    location: [entry.fields.location ?? []]
      .flat()
      .map((path) => text(at(document, path)))
      .find(Boolean),
    schedule: start
      ? {
          ...(entry.fields.schedule?.allDay &&
          at(document, entry.fields.schedule.allDay) === true
            ? { allDay: true as const }
            : {}),
          end: entry.fields.schedule?.end
            ? text(at(document, entry.fields.schedule.end))
            : undefined,
          start,
        }
      : undefined,
    summary: entry.fields.summary
      ? text(at(document, entry.fields.summary))
      : undefined,
    // A time is in its place's zone, else the app's, and so is a moment such
    // as a page's `publishedAt`; a day, or a date with a precision, has no
    // zone and names the same day everywhere.
    timezone:
      (entry.fields.timezone
        ? text(at(document, entry.fields.timezone))
        : undefined) ||
      (start ||
      (!entry.fields.dated &&
        entry.fields.date &&
        !isDay(text(at(document, entry.fields.date))))
        ? getSiteTimezone(payload)
        : undefined),
    title,
  }
}

/** A day, in milliseconds. */
const DAY = 24 * 60 * 60 * 1000

/** How far ahead a recurring collection is laid out without an end set. */
const OCCURRENCES_AHEAD = 7 * DAY

/**
 * Returns a recurring collection's items: each document as one item per
 * time it falls on in the window, the time as its schedule, soonest first.
 * The window runs a week from its start when the editor set no end.
 */
const occurrenceItems = (
  payload: Payload,
  entry: ListableEntry,
  documents: Document[],
  locale: string,
  window: { from?: null | string; until?: null | string },
): ListingItem[] => {
  const from = window.from ? new Date(window.from) : new Date()
  const until = window.until
    ? new Date(window.until)
    : new Date(from.getTime() + OCCURRENCES_AHEAD)
  return documents
    .flatMap((document) => {
      const item = toListingItem(payload, entry, document, locale)
      if (!item) return []
      return (entry.occurrences?.(document, { from, until }) ?? []).map(
        ({ end, start }) => ({
          ...item,
          // One key per time, for a view that lists the same document twice.
          id: `${item.id}@${start}`,
          schedule: { ...(end ? { end } : {}), start },
        }),
      )
    })
    .sort((a, b) => a.schedule.start.localeCompare(b.schedule.start))
}

/**
 * Returns how a listing sorts a collection's documents: by the editor's
 * choice, else by the registration's `sort`.
 */
export const buildListingSort = (
  entry: ListableEntry,
  sort: null | string | undefined,
): Sort => {
  const date = entry.fields.date ?? entry.fields.schedule?.start
  switch (sort) {
    case 'newest':
      return date ? `-${date}` : entry.fields.title
    case 'oldest':
      return date ?? entry.fields.title
    case 'title':
      return entry.fields.title
    default:
      return entry.sort ?? entry.fields.title
  }
}

/**
 * Returns the items of one collection a visitor may read, in the page's
 * locale with the app's fallback, through the registration. Reads with
 * `overrideAccess: false` and no user, so a page shows only what an
 * anonymous visitor may see.
 */
export const getCollectionListingItems = async (
  payload: Payload,
  entry: ListableEntry,
  {
    limit,
    locale,
    sort,
    where,
    window,
  }: {
    limit?: number
    locale: string
    sort?: null | string
    where?: Where
    /** For a recurring collection: the span its times are laid out over. */
    window?: { from?: null | string; until?: null | string }
  },
): Promise<ListingItem[]> => {
  const conditions = [entry.where, where].filter((w): w is Where => Boolean(w))
  if (entry.occurrences && window) {
    const { docs } = await payload.find({
      collection: entry.collection as never,
      depth: 1,
      locale: locale as TypedLocale,
      overrideAccess: false,
      pagination: false,
      ...(conditions.length > 0 ? { where: { and: conditions } } : {}),
    })
    return occurrenceItems(payload, entry, docs, locale, window).slice(
      0,
      limit ?? 12,
    )
  }
  const result = await payload.find({
    collection: entry.collection as never,
    depth: 1,
    limit: limit ?? 12,
    pagination: false,
    locale: locale as TypedLocale,
    overrideAccess: false,
    ...(buildSelect(entry) ? { select: buildSelect(entry) as never } : {}),
    sort: buildListingSort(entry, sort),
    ...(conditions.length > 0 ? { where: { and: conditions } } : {}),
  })
  return (result.docs as Document[]).flatMap((document) => {
    const item = toListingItem(payload, entry, document, locale)
    return item ? [item] : []
  })
}

/** What the listing block stores, as far as the fetch reads it. */
export type ListingQuery = {
  collection?: null | string
  filters?: null | Record<string, unknown>
  limit?: null | number
  populateBy?: null | string
  selectedDocs?: null | { relationTo: string; value: unknown }[]
  sort?: null | string
  /**
   * The view the items are for: a calendar or schedule lists from today
   * unless the editor set a start.
   */
  view?: null | string
  window?: null | {
    from?: null | string
    thisMonth?: boolean | null
    until?: null | string
  }
}

/** The views of what is coming, whose window starts today by default. */
const AHEAD_VIEWS = new Set(['calendar', 'schedule'])

/**
 * The paths of a tree's parent, its parent and the one above: how far a
 * `nested` filter reaches.
 */
const NESTED = [1, 2, 3].map(
  (levels) => (field: string) => Array(levels).fill(field).join('.'),
)

/**
 * Returns whether a stored date is a picked day: Payload's day picker keeps
 * it at 12:00 UTC, or at 11:30 or 11:15 UTC from a browser on a half- or
 * quarter-hour zone (it drops the fraction of the hour).
 */
const isPickedDay = (value: string): boolean =>
  /T(?:12:00|11:30|11:15):00(\.000)?Z$/.test(value)

/**
 * Returns a window an editor picked as days, from the start of its first
 * day to the end of its last in `timeZone`, the app's: compared as stored,
 * an event on the evening of the last day would fall outside. A side given
 * as an exact time is kept.
 */
export const expandToWholeDays = <
  W extends { from?: null | string; until?: null | string },
>(
  window: W,
  timeZone: string,
): W => {
  const shaped = { ...window }
  if (window.from && isPickedDay(window.from)) {
    shaped.from = getInstantInZone(
      getDayInZone(window.from, 'UTC'),
      '00:00',
      timeZone,
    ).toISOString()
  }
  if (window.until && isPickedDay(window.until)) {
    const next = new Date(`${getDayInZone(window.until, 'UTC')}T00:00:00.000Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    shaped.until = new Date(
      getInstantInZone(
        next.toISOString().slice(0, 10),
        '00:00',
        timeZone,
      ).getTime() - 1,
    ).toISOString()
  }
  return shaped
}

/**
 * Returns the `where` an editor's filters and window make, for one
 * registration; "this month" is the month on `timeZone`'s clock.
 */
export const buildListingWhere = (
  entry: ListableEntry,
  { filters, window }: Pick<ListingQuery, 'filters' | 'window'>,
  timeZone = 'UTC',
): Where | undefined => {
  const conditions: Where[] = []
  const own = filters?.[getFilterGroupName(entry.collection)] as
    | Record<string, unknown>
    | undefined
  for (const filter of entry.filters ?? []) {
    const value = own?.[filter.name]
    const field = filter.field ?? filter.name
    if (filter.type === 'relationship') {
      const ids = (Array.isArray(value) ? value : [value]).flatMap((v) => {
        const id = getId(v)?.toString()
        return id ? [id] : []
      })
      // A nested filter matches three levels of a tree (`NESTED`); a document
      // deeper under the chosen one is not matched.
      if (ids.length > 0)
        conditions.push(
          filter.nested
            ? { or: NESTED.map((up) => ({ [up(field)]: { in: ids } })) }
            : { [field]: { in: ids } },
        )
    } else {
      const values = (Array.isArray(value) ? value : [value]).filter(
        (v): v is string => typeof v === 'string',
      )
      if (values.length > 0) conditions.push({ [field]: { in: values } })
    }
  }
  const date = entry.fields.date ?? entry.fields.schedule?.start
  // Anniversaries: the month stored beside a date known to the month, in
  // any year, this month in the app's time zone.
  if (window?.thisMonth && entry.fields.dated)
    conditions.push({
      [`${entry.fields.dated}.month`]: {
        equals: Number(getDayInZone(new Date(), timeZone).slice(5, 7)),
      },
    })
  if (date && window?.from)
    conditions.push({ [date]: { greater_than_equal: window.from } })
  if (date && window?.until)
    conditions.push({ [date]: { less_than_equal: window.until } })
  return conditions.length > 0 ? { and: conditions } : undefined
}

/**
 * Returns the items a listing block shows: a collection narrowed by the
 * editor's filters, every document of a hand-picked selection in its order,
 * or the children of the page the block is on. A hand-picked document is read
 * again rather than trusted as populated, so its access and locale are the
 * page's.
 */
export const getListingItems = async (
  payload: Payload,
  query: ListingQuery,
  {
    document,
    locale,
  }: { document?: { collection: string; id: string }; locale: string },
): Promise<ListingItem[]> => {
  const limit = query.limit ?? undefined
  if (query.populateBy === 'selection') {
    const picked = (query.selectedDocs ?? []).flatMap(
      ({ relationTo, value }) => {
        const id = getId(value)?.toString()
        return id ? [{ collection: relationTo, id }] : []
      },
    )
    const byCollection = new Map<string, string[]>()
    for (const { collection, id } of picked) {
      byCollection.set(collection, [
        ...(byCollection.get(collection) ?? []),
        id,
      ])
    }
    const found = new Map<string, ListingItem>()
    await Promise.all(
      [...byCollection].map(async ([collection, ids]) => {
        const entry = getListableEntry(payload, collection)
        if (!entry) return
        const items = await getCollectionListingItems(payload, entry, {
          limit: ids.length,
          locale,
          where: { id: { in: ids } },
        })
        for (const item of items) found.set(`${collection}:${item.id}`, item)
      }),
    )
    return picked.flatMap(
      ({ collection, id }) => found.get(`${collection}:${id}`) ?? [],
    )
  }
  if (query.populateBy === 'children') {
    const entry = document
      ? getListableEntry(payload, document.collection)
      : undefined
    if (!entry) return []
    return getCollectionListingItems(payload, entry, {
      limit,
      locale,
      sort: query.sort,
      where: { parent: { equals: document!.id } },
    })
  }
  const entry = query.collection
    ? getListableEntry(payload, query.collection)
    : undefined
  if (!entry) return []
  const ahead = Boolean(query.view && AHEAD_VIEWS.has(query.view))
  const picked = query.window
    ? expandToWholeDays(query.window, getSiteTimezone(payload))
    : undefined
  const window =
    ahead && !picked?.from
      ? { ...picked, from: new Date().toISOString() }
      : picked
  return getCollectionListingItems(payload, entry, {
    limit,
    locale,
    // What is coming reads soonest first, whatever the registration's order.
    sort:
      ahead && (!query.sort || query.sort === 'default')
        ? 'oldest'
        : query.sort,
    where: buildListingWhere(
      entry,
      { filters: query.filters, window },
      getSiteTimezone(payload),
    ),
    // What recurs is laid out from the window's start, or from now.
    window: { ...window, from: window?.from ?? new Date().toISOString() },
  })
}

/**
 * Where MapLibre's worker is served: MapLibre's own recipe for a bundled
 * app copies it into the app's public folder before it builds.
 */
const MAP_WORKER_URL = '/maplibre/maplibre-gl-worker.mjs'

/**
 * Returns what the view is handed beside the items: the listed collection's
 * calendar subscription, narrowed as the listing is, where the collection
 * has one; and, for the map view, the base map's styles.
 */
export const getListingContext = (
  payload: Payload,
  query: ListingQuery,
  locale: string,
): ListingContext => {
  const entry =
    query.populateBy === 'collection' && query.collection
      ? getListableEntry(payload, query.collection)
      : undefined
  const subscribe = entry?.calendarHref?.(
    getLocales(payload),
    locale,
    query.filters?.[getFilterGroupName(entry.collection)] as
      | Record<string, unknown>
      | undefined,
  )
  const map =
    query.view === 'map'
      ? { ...getKeptBaseMap(payload.config), workerUrl: MAP_WORKER_URL }
      : undefined
  return { ...(map ? { map } : {}), ...(subscribe ? { subscribe } : {}) }
}
