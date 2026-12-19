import type { BasePayload, CollectionSlug, GlobalSlug } from 'payload'

import {
  getDefaultLocale,
  getSiteLocaleCodes,
} from '@pravahaone/shared/payload'

import type { ResolvedTranslateOptions } from './options'

/**
 * Warns at init, with their number, of documents whose `sourceLocale` names
 * a locale the app no longer has. Each is read as written in the default
 * locale, so the job would translate from there. An app in one language
 * has none, and a table that cannot answer, as before its first migration,
 * counts none.
 */
export const warnOfUnknownSourceLocales = async (
  payload: BasePayload,
  { collections, globals }: ResolvedTranslateOptions,
): Promise<void> => {
  if (!payload.config.localization) return
  const codes = getSiteLocaleCodes(payload)
  const counts = await Promise.all(
    [
      ...Object.keys(collections).map(async (slug) => {
        const { totalDocs } = await payload.count({
          collection: slug as CollectionSlug,
          overrideAccess: true,
          where: {
            and: [
              { sourceLocale: { exists: true } },
              { sourceLocale: { not_in: [...codes] } },
            ],
          },
        })
        return totalDocs
      }),
      ...Object.keys(globals).map(async (slug) => {
        const stored = (await payload.findGlobal({
          slug: slug as GlobalSlug,
          depth: 0,
          overrideAccess: true,
          select: { sourceLocale: true } as never,
        })) as { sourceLocale?: null | string }
        return stored.sourceLocale && !codes.includes(stored.sourceLocale)
          ? 1
          : 0
      }),
    ].map((count) => count.catch(() => 0)),
  )
  const total = counts.reduce((sum, count) => sum + count, 0)
  if (total === 0) return
  payload.logger.warn(
    `translate: ${total} document(s) name a source locale the app no longer has, and are read as written in the default locale (${getDefaultLocale(payload)}).`,
  )
}
