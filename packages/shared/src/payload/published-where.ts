import type { CollectionSlug, Payload, Where } from 'payload'
import { hasLocalizeStatusEnabled } from 'payload/shared'

const PUBLISHED = { equals: 'published' } as const

/**
 * "Published", as a query, for a reader in any language. Payload keeps status
 * per language wherever a collection has a localized field (it follows from
 * the fields), so a page published in the default language has no status in
 * another and a query in that one finds nothing, though its fields would
 * have fallen back. The rule here: the default language is the
 * fallback everywhere, so a document exists in a language once published in
 * it or in the default one. Every read rule and public query asks this
 * instead of writing `_status` out; a collection whose status is not per
 * language, or a one-language site, gets the plain clause.
 */
export const publishedWhere = (
  payload: Payload,
  collection: string,
  locale?: null | string,
): Where => {
  const { localization } = payload.config
  if (
    !localization ||
    // Optional: a rule is also asked with a config and no running Payload
    // (the access matrix), and must answer, not throw.
    !hasLocalizeStatusEnabled(
      payload.collections?.[collection as CollectionSlug]?.config ?? {},
    ) ||
    locale === localization.defaultLocale
  ) {
    return { _status: PUBLISHED }
  }
  return {
    or: [
      { _status: PUBLISHED },
      { [`_status.${localization.defaultLocale}`]: PUBLISHED },
    ],
  }
}

/** Whether a `_status`, or one read by language (`locale: 'all'`), says published in any. */
export const isPublished = (status: unknown): boolean =>
  status === 'published' ||
  (typeof status === 'object' &&
    status !== null &&
    Object.values(status as Record<string, unknown>).includes('published'))
