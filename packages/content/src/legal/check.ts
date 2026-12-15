import type { CollectionSlug, Payload, Where } from 'payload'

import { getDefaultLocale } from '@pravahaone/shared/payload'

import { getContentSlugMap } from '../options'
import {
  getCoveredBy,
  getLivePolicyFeatures,
  getLivePolicyValues,
  getContentPolicy,
} from './policy'
import {
  splitByLocale,
  getCoveredFeatures,
  getStatedValues,
  getUnfinished,
} from './values'

/**
 * A value a published document states that the configuration no longer
 * decides the same way.
 */
export type MovedValue = {
  /** The languages whose text states it. */
  locales: string[]
  name: string
  /**
   * What the configuration decides now; `null` where the setting no longer
   * applies.
   */
  now: null | string
  /** What the published text states. */
  stated: string
}

/** A feature and the languages whose text it concerns. */
export type FeatureGap = { locales: string[]; name: string }

/**
 * The check of one legal document: what it says that is no longer, or not
 * yet, so, and what keeps its next version from being published.
 */
export type LegalDocumentCheck = {
  /**
   * Of the version a reader sees (the draft, where none is published):
   * features on that its type must cover and a language's text does not,
   * and features it covers that are switched off.
   */
  features: { dropped: FeatureGap[]; uncovered: FeatureGap[] }
  id: number | string
  /** The languages its text is written in. */
  locales: string[]
  /** Values the published text states that a setting now decides otherwise. */
  moved: MovedValue[]
  published: boolean
  /**
   * Whether a draft newer than the published version states every moved
   * value as the configuration does now.
   */
  refreshed: boolean
  title: string
  type: string
  /**
   * What keeps the latest version from being published, and in which
   * languages.
   */
  unfinished: { locales: string[]; placeholder: boolean; unfilled: string[] }
}

type LegalDocumentRow = {
  body?: unknown
  id: number | string
  title?: unknown
  type?: unknown
}

/** Returns a document's bodies by locale, leaving out a locale with none. */
const getBodies = (doc: LegalDocumentRow | undefined): [string, unknown][] =>
  splitByLocale(doc?.body).filter(([, body]) => Boolean(body))

/**
 * Returns what each declared value states now, by name: the configuration's
 * reading, or empty where the setting no longer applies, so the sentence
 * stating it is to be removed. A value that could not be read is left out,
 * so the text keeps what it states.
 */
export const getCurrentStatedValues = async (
  payload: Payload,
): Promise<Map<string, string>> =>
  new Map(
    [...(await getLivePolicyValues(payload))].map(([name, value]) => [
      name,
      value ?? '',
    ]),
  )

/**
 * Returns the values a document's text states that `now` decides
 * otherwise, merged across languages.
 */
const movedIn = (
  bodies: [string, unknown][],
  now: ReadonlyMap<string, string>,
): MovedValue[] => {
  const moved = new Map<string, MovedValue>()
  for (const [locale, body] of bodies) {
    for (const { name, value } of getStatedValues(body)) {
      const decided = now.get(name)
      if (decided === undefined || decided === value) continue
      const key = `${name}\u0000${value}`
      const entry = moved.get(key) ?? {
        locales: [],
        name,
        now: decided === '' ? null : decided,
        stated: value,
      }
      if (locale && !entry.locales.includes(locale)) entry.locales.push(locale)
      moved.set(key, entry)
    }
  }
  return [...moved.values()]
}

/**
 * Returns the features a document's type must cover that a language's text
 * does not, and those it covers that are off.
 */
const featureGaps = (
  payload: Payload,
  type: string,
  bodies: [string, unknown][],
  on: ReadonlySet<string>,
): LegalDocumentCheck['features'] => {
  const covered = bodies.map(
    ([locale, body]) => [locale, getCoveredFeatures(body)] as const,
  )
  const required = [...getContentPolicy(payload).features]
    .filter(([, feature]) => getCoveredBy(feature).includes(type))
    .map(([name]) => name)
  const uncovered = required
    .filter((name) => on.has(name))
    .map((name) => ({
      locales: covered
        .filter(([, features]) => !features.has(name))
        .map(([locale]) => locale),
      name,
    }))
  const tagged = new Set(covered.flatMap(([, features]) => [...features]))
  const dropped = [...tagged]
    .filter((name) => !on.has(name))
    .map((name) => ({
      locales: covered
        .filter(([, features]) => features.has(name))
        .map(([locale]) => locale),
      name,
    }))
  return {
    dropped,
    uncovered: uncovered.filter(({ locales }) => locales.length > 0),
  }
}

/**
 * Checks each legal document, or the one `id` names, against the
 * configuration as it is now: the values its published text states that a
 * setting now decides otherwise, and whether a draft already restates
 * them; the features its type must cover that a language leaves out, and
 * those it covers that are off; and what keeps its latest version from
 * being published.
 */
export const checkLegalDocuments = async (
  payload: Payload,
  { id }: { id?: number | string } = {},
): Promise<LegalDocumentCheck[]> => {
  // Read untyped, as the rows are, so an app whose generated types lack the
  // plugin's collections reads them too.
  const collection = getContentSlugMap(payload).legalDocuments as CollectionSlug
  const getLegalVersions = (draft: boolean) => {
    const where: Where[] = [
      ...(id === undefined ? [] : [{ id: { equals: id } }]),
      ...(draft ? [] : [{ _status: { equals: 'published' } }]),
    ]
    return payload.find({
      collection,
      depth: 0,
      draft,
      locale: 'all',
      overrideAccess: true,
      pagination: false,
      ...(where.length > 0 ? { where: { and: where } } : {}),
    })
  }
  const [latest, published, now, on] = await Promise.all([
    getLegalVersions(true),
    getLegalVersions(false),
    getCurrentStatedValues(payload),
    getLivePolicyFeatures(payload),
  ])
  const publishedById = new Map(
    (published.docs as LegalDocumentRow[]).map((doc) => [doc.id, doc]),
  )
  const defaultLocale = getDefaultLocale(payload)

  return (latest.docs as LegalDocumentRow[]).map((doc) => {
    const live = publishedById.get(doc.id)
    const type = typeof doc.type === 'string' ? doc.type : 'other'
    const moved = live ? movedIn(getBodies(live), now) : []
    const unfinished = getBodies(doc).map(
      ([locale, body]) => [locale, getUnfinished(body)] as const,
    )
    const titles = new Map(splitByLocale(doc.title))
    const title = titles.get(defaultLocale) ?? [...titles.values()][0]
    return {
      features: featureGaps(payload, type, getBodies(live ?? doc), on),
      id: doc.id,
      locales: getBodies(doc).map(([locale]) => locale),
      moved,
      published: Boolean(live),
      // The latest version is the published one where no draft waits,
      // and that one states what moved.
      refreshed: moved.length > 0 && movedIn(getBodies(doc), now).length === 0,
      title: typeof title === 'string' && title ? title : String(doc.id),
      type,
      unfinished: {
        locales: unfinished
          .filter(
            ([, { placeholder, unfilled }]) =>
              placeholder || unfilled.length > 0,
          )
          .map(([locale]) => locale),
        placeholder: unfinished.some(([, { placeholder }]) => placeholder),
        unfilled: [
          ...new Set(unfinished.flatMap(([, { unfilled }]) => unfilled)),
        ],
      },
    }
  })
}
