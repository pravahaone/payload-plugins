import { createHash } from 'node:crypto'

import { isolateObjectProperty, sanitizeFallbackLocale } from 'payload'
import type { Payload, PayloadRequest } from 'payload'

import { getId } from '@pravahaone/shared'
import { createRefusalError } from '@pravahaone/shared/payload'

import { resolveWaiver } from '../lib/waiver'
import { getReservationOptions } from '../options'
import {
  LOCATIONS_SLUG,
  STAY_TYPES_SLUG,
  WAIVER_SNAPSHOTS_SLUG,
} from '../slugs'
import type { Event, WaiverSnapshot } from '../types'

/**
 * A waiver rule and document, as a location, an event or a stay type has them.
 */
type WaiverSetting = { waiver?: unknown; waiverRule?: null | string }

/** One locale's wording of a frozen waiver. */
export type WaiverText = { body: unknown; title: string }

/** The frozen wording by locale, as the snapshot's `content` holds it. */
export type WaiverContent = Record<string, WaiverText>

/**
 * Returns the SHA-256 hash of the frozen content, every locale, in a stable key
 * order.
 */
const hashWaiver = (content: WaiverContent): string => {
  const ordered = Object.keys(content)
    .sort()
    .map((locale) => [locale, content[locale]])
  return createHash('sha256').update(JSON.stringify(ordered)).digest('hex')
}

/**
 * Returns a legal document's current published wording in every app locale it
 * has text for, ready to freeze. A locale without text is left out, and its
 * reader is shown the language it falls back to (`getWaiverText`); the
 * acceptance's own `locale` records the reader's.
 */
export const getWaiverContent = async (
  req: PayloadRequest,
  documentId: number | string,
): Promise<{
  content: WaiverContent
  effectiveDate: null | string
  version: null | string
}> => {
  const document = (await req.payload.findByID({
    collection: getReservationOptions(req.payload).slugMap.legalDocuments,
    id: documentId,
    depth: 0,
    draft: false,
    locale: 'all',
    overrideAccess: true,
    req: isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as unknown as {
    _status?: null | Record<string, string> | string
    body?: unknown
    effectiveDate?: null | string
    title?: Record<string, string> | string
    version?: null | string
  }
  const locales = req.payload.config.localization
    ? req.payload.config.localization.localeCodes
    : ['en']
  // A document is published one language at a time, and one never published
  // holds its first draft in the same document, so only a published
  // language's text is a waiver anyone may accept.
  const published = (locale: string) =>
    (typeof document._status === 'object' && document._status
      ? document._status[locale]
      : document._status) === 'published'
  const content: WaiverContent = {}
  for (const locale of locales.filter(published)) {
    const title =
      typeof document.title === 'object' && document.title
        ? document.title[locale]
        : typeof document.title === 'string'
          ? document.title
          : undefined
    const body =
      typeof document.body === 'object' && document.body
        ? (document.body as Record<string, unknown>)[locale]
        : undefined
    if (!title && !body) continue
    content[locale] = { body: body ?? null, title: title ?? '' }
  }
  if (Object.keys(content).length === 0) {
    throw createRefusalError(
      400,
      'reservation.refusals.notSetUp',
      'The waiver document has no published text.',
    )
  }
  return {
    content,
    effectiveDate: document.effectiveDate ?? null,
    version: document.version ?? null,
  }
}

/**
 * Freezes a document's wording now as a snapshot: for an event, its own; for a
 * stay booked alone, one shared by every stay that read the same wording, found
 * by document and hash, so there is one copy per wording rather than per stay.
 */
export const freezeWaiver = async (
  req: PayloadRequest,
  documentId: number | string,
  { eventId }: { eventId?: number | string } = {},
): Promise<WaiverSnapshot> => {
  const { content, effectiveDate, version } = await getWaiverContent(
    req,
    documentId,
  )
  const hash = hashWaiver(content)
  if (!eventId) {
    const shared = await req.payload.findOne({
      collection: WAIVER_SNAPSHOTS_SLUG,
      depth: 0,
      overrideAccess: true,
      req,
      where: {
        and: [
          { document: { equals: documentId } },
          { hash: { equals: hash } },
          { event: { exists: false } },
        ],
      },
    })
    if (shared) return shared as WaiverSnapshot
  }
  return (await req.payload.create({
    collection: WAIVER_SNAPSHOTS_SLUG,
    data: {
      content,
      document: documentId,
      effectiveDate,
      event: eventId ?? null,
      frozenAt: new Date().toISOString(),
      hash,
      version,
    } as never,
    depth: 0,
    overrideAccess: true,
    req,
  })) as WaiverSnapshot
}

/** Returns the event's frozen waiver, when it has been frozen. */
const eventWaiverSnapshot = async (
  req: PayloadRequest,
  eventId: number | string,
): Promise<null | WaiverSnapshot> => {
  const found = await req.payload.findOne({
    collection: WAIVER_SNAPSHOTS_SLUG,
    depth: 0,
    overrideAccess: true,
    req,
    where: { event: { equals: eventId } },
  })
  return found as WaiverSnapshot | null
}

/**
 * Returns a location's waiver rule and document, where the app has locations
 * and the event or stay names one.
 */
export const getLocationWaiverSetting = async (
  req: PayloadRequest,
  location: unknown,
): Promise<null | WaiverSetting> => {
  const id = getId(location)
  if (id === undefined || !getReservationOptions(req.payload).places)
    return null
  return (await req.payload.findByID({
    collection: LOCATIONS_SLUG,
    depth: 0,
    disableErrors: true,
    id,
    overrideAccess: true,
    req,
    select: { waiver: true, waiverRule: true },
  })) as null | WaiverSetting
}

/**
 * Returns the waiver a stay of a type asks for at a location (`askedWaiver`):
 * the location's rule before the type's, and the type's document before the
 * location's. A stay booked with a registration follows its event instead,
 * which its caller resolves.
 */
export const resolveStayWaiver = async (
  req: PayloadRequest,
  { location, stayType }: { location: unknown; stayType: unknown },
): Promise<null | { document?: unknown }> => {
  if (!getReservationOptions(req.payload).waivers) return null
  const typeId = getId(stayType)
  const [type, place] = await Promise.all([
    typeof stayType === 'object' && stayType
      ? (stayType as WaiverSetting)
      : typeId === undefined
        ? null
        : (req.payload.findByID({
            collection: STAY_TYPES_SLUG,
            depth: 0,
            disableErrors: true,
            id: typeId,
            overrideAccess: true,
            req,
            select: { waiver: true, waiverRule: true },
          }) as Promise<null | WaiverSetting>),
    getLocationWaiverSetting(req, location),
  ])
  return resolveWaiver({
    documents: [type?.waiver, place?.waiver],
    rules: [place?.waiverRule, type?.waiverRule],
  })
}

/**
 * Returns the waiver an event asks for (`askedWaiver`): the document frozen for
 * it once anyone has accepted one, else what its own rule and document and its
 * location's say.
 */
export const resolveEventWaiver = async (
  req: PayloadRequest,
  event: Pick<Event, 'id' | 'location' | 'waiver' | 'waiverRule'>,
): Promise<null | { document?: unknown }> => {
  if (!getReservationOptions(req.payload).waivers) return null
  const frozen = await eventWaiverSnapshot(req, event.id)
  if (frozen) return { document: frozen.document }
  const location = await getLocationWaiverSetting(req, event.location)
  return resolveWaiver({
    documents: [event.waiver, location?.waiver],
    rules: [event.waiverRule, location?.waiverRule],
  })
}

/**
 * The `context` key where a request caches what its event reads resolve the
 * waiver against.
 */
const ON_READ = 'pravaha.reservation.askedWaivers'

type OnRead = {
  frozen: Map<string, unknown>
  locations: Map<string, WaiverSetting>
}

/**
 * Returns the waiver an event asks for, as a read reports it (its virtual
 * `askedWaiver`): what `resolveEventWaiver` says, against the frozen waivers
 * and the locations' settings fetched once per request, so a page listing a
 * hundred events makes two reads, not two hundred.
 */
export const resolveEventWaiverOnRead = async (
  req: PayloadRequest,
  event: Pick<Event, 'id' | 'location' | 'waiver' | 'waiverRule'>,
): Promise<null | { document?: unknown }> => {
  const context = (req.context ??= {}) as Record<string, unknown>
  const loading = (context[ON_READ] ??= (async (): Promise<OnRead> => {
    const [snapshots, locations] = await Promise.all([
      req.payload.find({
        collection: WAIVER_SNAPSHOTS_SLUG,
        depth: 0,
        limit: 0,
        overrideAccess: true,
        pagination: false,
        req,
        select: { document: true, event: true },
        where: { event: { exists: true } },
      }),
      getReservationOptions(req.payload).places
        ? req.payload.find({
            collection: LOCATIONS_SLUG,
            depth: 0,
            limit: 0,
            overrideAccess: true,
            pagination: false,
            req,
            select: { waiver: true, waiverRule: true },
          })
        : { docs: [] },
    ])
    return {
      frozen: new Map(
        (snapshots.docs as WaiverSnapshot[]).map((snapshot) => [
          String(getId(snapshot.event)),
          snapshot.document,
        ]),
      ),
      locations: new Map(
        (locations.docs as ({ id: number | string } & WaiverSetting)[]).map(
          (location) => [String(location.id), location],
        ),
      ),
    }
  })()) as Promise<OnRead>
  const { frozen, locations } = await loading
  if (frozen.has(String(event.id))) {
    return { document: frozen.get(String(event.id)) }
  }
  const location = locations.get(String(getId(event.location)))
  return resolveWaiver({
    documents: [event.waiver, location?.waiver],
    rules: [event.waiverRule, location?.waiverRule],
  })
}

/**
 * Returns the event's frozen waiver, freezing it now if not yet frozen: called
 * on the first registration, in its transaction, where the event is already
 * locked, so two first registrations cannot freeze twice. `null` where the
 * event asks for none; throws where it asks for one and names no document.
 */
export const ensureEventWaiverFrozen = async (
  req: PayloadRequest,
  event: Pick<Event, 'id' | 'location' | 'waiver' | 'waiverRule'>,
): Promise<null | WaiverSnapshot> => {
  if (!getReservationOptions(req.payload).waivers) return null
  const existing = await eventWaiverSnapshot(req, event.id)
  if (existing) return existing
  const asked = await resolveEventWaiver(req, event)
  if (!asked) return null
  return freezeWaiver(req, requireWaiverDocument(asked), { eventId: event.id })
}

/**
 * Returns the document of the waiver an event asks for (`resolveEventWaiver`);
 * throws as not set up where it names none.
 */
const requireWaiverDocument = (asked: {
  document?: unknown
}): number | string => {
  const documentId = getId(asked.document)
  if (documentId === undefined) {
    throw createRefusalError(
      400,
      'reservation.refusals.notSetUp',
      'This event asks a waiver and names none; one must be set before anyone can register.',
    )
  }
  return documentId
}

/**
 * Refuses as not set up an event whose waiver is not frozen yet and whose
 * document has no published text, which the first registration would fail to
 * freeze; read before anything is placed, so every address hears it alike.
 */
export const requireWaiverText = async (
  req: PayloadRequest,
  event: Pick<Event, 'id'>,
  asked: { document?: unknown },
): Promise<void> => {
  const documentId = requireWaiverDocument(asked)
  if (await eventWaiverSnapshot(req, event.id)) return
  await getWaiverContent(req, documentId)
}

/**
 * Returns whether the event's waiver is frozen, after which it cannot change.
 */
export const isEventWaiverFrozen = async (
  req: PayloadRequest,
  eventId: number | string,
): Promise<boolean> => Boolean(await eventWaiverSnapshot(req, eventId))

/**
 * Returns the language a reader in `locale` falls back to for a waiver's
 * wording, by the app's own rule (`sanitizeFallbackLocale`): the locale's
 * `fallbackLocale`, else the default language. The default language too
 * where the app turns fallback off, since an accepted waiver always has
 * words to show.
 */
export const getWaiverFallback = (
  payload: Pick<Payload, 'config'>,
  locale: string,
): string => {
  const { localization } = payload.config
  if (!localization) return locale
  // Left out, the fallback is the app's own, as on a Local API read.
  const fallback = sanitizeFallbackLocale({
    fallbackLocale: undefined as never,
    locale,
    localization,
  })
  const first = Array.isArray(fallback) ? fallback[0] : fallback
  return typeof first === 'string' ? first : localization.defaultLocale
}

/**
 * Returns the wording to show a reader: their locale's, else that of the
 * language theirs falls back to (`getWaiverFallback`), else any.
 */
export const getWaiverText = (
  content: unknown,
  locale: string,
  fallbackLocale: string,
): null | WaiverText => {
  if (!content || typeof content !== 'object') return null
  const byLocale = content as WaiverContent
  return (
    byLocale[locale] ??
    byLocale[fallbackLocale] ??
    Object.values(byLocale)[0] ??
    null
  )
}
