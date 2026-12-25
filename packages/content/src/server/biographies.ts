import type { Payload } from 'payload'

import { getSiteLocaleCodes } from '@pravahaone/shared/payload'

import { localizeHref } from '../lib/localize-href'
import { getContentSlugMap } from '../options'
import { findSearchableEntry } from '../search/searchable-entries'

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value ? value : undefined

/**
 * Returns where a byline sends a reader for one biography, as read: where
 * its link says (a URL, or a page read with its `path`), else its own page;
 * undefined where it has neither.
 */
export const getBiographyHref = (
  payload: Payload,
  biography: object,
  locale: string,
): string | undefined => {
  const read = biography as Record<string, unknown>
  const slugs = getContentSlugMap(payload)
  const locales = getSiteLocaleCodes(payload)
  const { page, type, url } = (read.link ?? {}) as Record<string, unknown>
  const target = text(url)
  if (type === 'url' && target) return localizeHref(locales, target, locale)
  if (type === 'page' && page && typeof page === 'object') {
    const path = (page as Record<string, unknown>).path
    const pages = findSearchableEntry(payload, slugs.pages)
    if (pages && typeof path === 'string') {
      return pages.href(locales, path, locale)
    }
  }
  const slug = text(read.slug)
  return slug
    ? findSearchableEntry(payload, slugs.biographies)?.href(
        locales,
        slug,
        locale,
      )
    : undefined
}
