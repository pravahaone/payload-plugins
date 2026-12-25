import type { MetadataRoute } from 'next'

import type { CollectionSlug, Payload, TypedLocale } from 'payload'

import {
  getDefaultLocale,
  getSiteLocaleCodes,
  getSourceLocale,
} from '@pravahaone/shared/payload'

import { getSearchableEntries } from '../search/searchable-entries'

/**
 * Returns whether a collection keeps the translate plugin's
 * `localeUpdatedAt`, which says whether a locale was ever written.
 */
const tracksTranslation = (payload: Payload, collection: string): boolean =>
  Boolean(
    payload.collections[
      collection as CollectionSlug
    ]?.config.flattenedFields.some((field) => field.name === 'localeUpdatedAt'),
  )

type Row = {
  address: string
  languages: Map<string, string>
  lastModified: string
  sourceLocale: string
}

/**
 * Returns the sitemap's reader: every published document of every
 * searchable collection, in each locale it is written in, each entry
 * naming all its locales, itself included, and `x-default` for the default
 * locale, or for the document's source locale where the default was never
 * written, since Google ignores a cluster whose members do not all list the
 * same set. A locale a document was never translated into (no
 * `localeUpdatedAt` there) is left out, since its page is a duplicate of
 * the source locale's. Read as a visitor, one query per collection per
 * locale.
 */
export const createSitemap =
  (getPayload: () => Promise<Payload>) =>
  async (): Promise<MetadataRoute.Sitemap> => {
    const payload = await getPayload()
    const locales = getSiteLocaleCodes(payload)
    const defaultLocale = getDefaultLocale(payload)
    const origin = payload.config.serverURL
    const rows = new Map<string, Row>()

    for (const entry of getSearchableEntries(payload)) {
      const tracked = tracksTranslation(payload, entry.collection)
      const addressField = entry.addressField ?? 'slug'
      for (const locale of locales) {
        const { docs } = await payload.find({
          collection: entry.collection as CollectionSlug,
          // A registration's `toRow` reads relationships, at depth 1 as
          // the search row's address is read.
          depth: entry.toRow ? 1 : 0,
          fallbackLocale: false,
          limit: 0,
          locale: locale as TypedLocale,
          overrideAccess: false,
          pagination: false,
          ...(entry.toRow
            ? {}
            : {
                select: {
                  [addressField]: true,
                  ...(tracked
                    ? { localeUpdatedAt: true, sourceLocale: true }
                    : {}),
                  updatedAt: true,
                } as never,
              }),
          // What a registration says is public beyond being published.
          ...(entry.publicWhere ? { where: entry.publicWhere } : {}),
        })
        for (const doc of docs as unknown as Record<string, unknown>[]) {
          // The address the search row links to: the registration's own,
          // such as an entry's under its publication, else the field's.
          const address = entry.toRow?.(doc).slug ?? doc[addressField]
          if (typeof address !== 'string' || !address) continue
          const sourceLocale = getSourceLocale(payload, doc)
          if (tracked && locale !== sourceLocale && !doc.localeUpdatedAt)
            continue
          const href = entry.href(locales, address, locale)
          if (!href) continue
          const key = `${entry.collection}:${String(doc.id)}`
          const row = rows.get(key) ?? {
            address,
            languages: new Map<string, string>(),
            lastModified:
              typeof doc.updatedAt === 'string'
                ? doc.updatedAt
                : new Date().toISOString(),
            sourceLocale,
          }
          row.languages.set(
            locale,
            // A sitemap's addresses are percent-encoded, as a URL writes them.
            origin ? new URL(href, origin).toString() : href,
          )
          rows.set(key, row)
        }
      }
    }

    return [...rows.values()].flatMap((row) => {
      const { languages, lastModified } = row
      const fallback =
        languages.get(defaultLocale) ?? languages.get(row.sourceLocale)
      const set = Object.fromEntries([
        ...languages.entries(),
        ...(fallback ? [['x-default', fallback] as const] : []),
      ])
      return [...languages.values()].map((url) => ({
        alternates: { languages: set },
        lastModified,
        url,
      }))
    })
  }
