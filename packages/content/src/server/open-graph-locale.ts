import type {
  BasePayload,
  CollectionSlug,
  DefaultDocumentIDType,
  TypedLocale,
} from 'payload'

import { getFormattingLocale } from '@pravahaone/shared'
import { getSiteLocaleCodes, getSourceLocale } from '@pravahaone/shared/payload'

/**
 * Returns a locale code as Open Graph writes one, `language_TERRITORY`: the
 * territory the code names (`pt-BR` is `pt_BR`), else the app's country
 * (`es` in `US` is `es_US`). With neither it is the language alone. A code
 * `Intl.Locale` does not read is returned as written.
 */
export const formatOpenGraphLocale = (
  code: string,
  country?: null | string,
): string => {
  try {
    const { language, region } = new Intl.Locale(
      getFormattingLocale(code, country),
    )
    return region ? `${language}_${region}` : language
  } catch {
    return code
  }
}

/**
 * Returns the app's other locales a visitor can read a document in, for
 * the page that shows `locale`'s words: each locale the document is
 * published in, by one visitor's read per locale without fallback. Where the
 * translate plugin tracks the document (it has `sourceUpdatedAt`), a locale
 * counts only if it is the source locale or has a `localeUpdatedAt`, as in
 * the sitemap: a locale never written shows the source's words.
 */
export const getAlternateLocales = async ({
  collection,
  doc,
  locale,
  payload,
}: {
  collection?: string
  doc: null | object
  locale: string
  payload: Pick<BasePayload, 'collections' | 'config' | 'findByID'>
}): Promise<readonly string[]> => {
  const record = (doc ?? {}) as Record<string, unknown>
  // A document of no collection, or of one Payload does not have, has no
  // other locale to read.
  const fields =
    collection && record.id !== undefined
      ? payload.collections[collection as CollectionSlug]?.config
          .flattenedFields
      : undefined
  if (!collection || !fields) return []
  // Only the fields the collection has: `_status` comes with drafts, and
  // `localeUpdatedAt` with the translate plugin.
  const select = Object.fromEntries(
    ['_status', 'localeUpdatedAt']
      .filter((name) => fields.some((field) => field.name === name))
      .map((name) => [name, true]),
  )
  const tracked = 'sourceUpdatedAt' in record
  const sourceLocale = getSourceLocale(payload, record)
  const others = getSiteLocaleCodes(payload).filter((code) => code !== locale)
  const reads = await Promise.all(
    others.map(
      (code) =>
        payload.findByID({
          id: record.id as DefaultDocumentIDType,
          collection: collection as CollectionSlug,
          depth: 0,
          disableErrors: true,
          fallbackLocale: false,
          locale: code as TypedLocale,
          overrideAccess: false,
          select: select as never,
        }) as Promise<null | { _status?: unknown; localeUpdatedAt?: unknown }>,
    ),
  )
  return others.filter((code, at) => {
    const read = reads[at]
    // Payload keeps `_status` per locale: a document published in one
    // locale reads as a draft in a locale it is not published in.
    if (!read || read._status === 'draft') return false
    return !tracked || code === sourceLocale || Boolean(read.localeUpdatedAt)
  })
}
