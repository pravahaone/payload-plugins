import type { CollectionSlug, Payload, Where } from 'payload'
import { hasLocalizeStatusEnabled } from 'payload/shared'

const PUBLISHED = { equals: 'published' } as const

/**
 * Builds the `where` for "published" for a reader in `locale`. Payload
 * keeps status per locale wherever a collection has a localized field, so a
 * document published in the default locale has no status in another, and a
 * query there finds nothing though its fields would fall back. Here a
 * document is published in a locale once published in it or in the default
 * locale. A collection whose status is not per locale, or an app with one
 * locale, gets the plain clause.
 */
export const buildPublishedWhere = (
  payload: Payload,
  collection: string,
  locale?: null | string,
): Where => {
  const { localization } = payload.config
  if (
    !localization ||
    // Optional: a rule may be asked with a config and no running Payload,
    // and must answer, not throw.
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

/**
 * Returns whether a `_status`, or one read per locale (`locale: 'all'`),
 * says published in any.
 */
export const isPublished = (status: unknown): boolean =>
  status === 'published' ||
  (typeof status === 'object' &&
    status !== null &&
    Object.values(status as Record<string, unknown>).includes('published'))
