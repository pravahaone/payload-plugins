import type {
  BasePayload,
  CollectionSlug,
  DefaultDocumentIDType,
  TypedLocale,
} from 'payload'

import { getDefaultLocale, getSourceLocale } from '@pravahaone/shared/payload'

/**
 * Returns the locale whose page is canonical for `doc` read in `locale`:
 * `locale` itself where the document is written in it, else the locale
 * whose words that page shows. The translate plugin's fields say which: a
 * document is written in its source locale and in each locale that has a
 * `localeUpdatedAt`. A document without `sourceUpdatedAt` is taken as
 * written.
 */
export const getCanonicalLocale = async ({
  collection,
  doc,
  locale,
  payload,
}: {
  collection?: string
  doc: null | object
  locale: string
  payload: Pick<BasePayload, 'config' | 'findByID'>
}): Promise<string> => {
  const record = (doc ?? {}) as Record<string, unknown>
  if (!('sourceUpdatedAt' in record)) return locale
  const defaultLocale = getDefaultLocale(payload)
  const sourceLocale = getSourceLocale(payload, record)
  if (locale === sourceLocale) return locale
  // Neither this locale nor the default one it falls back to is written.
  if (!record.localeUpdatedAt) return sourceLocale
  if (locale === defaultLocale || sourceLocale === defaultLocale) return locale
  // The read behind `doc` falls back to the default locale, which has a
  // date of its own here, so the date may be the default locale's.
  const own =
    collection && record.id !== undefined
      ? ((await payload.findByID({
          id: record.id as DefaultDocumentIDType,
          collection: collection as CollectionSlug,
          depth: 0,
          disableErrors: true,
          fallbackLocale: false,
          locale: locale as TypedLocale,
          overrideAccess: false,
          select: { localeUpdatedAt: true } as never,
        })) as null | { localeUpdatedAt?: unknown })
      : null
  return own?.localeUpdatedAt ? locale : defaultLocale
}
