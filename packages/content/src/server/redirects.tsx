import type { CollectionSlug, Payload } from 'payload'

import { getSiteLocaleCodes } from '@pravahaone/shared/payload'

import { localizeHref } from '../lib/localize-href'
import { getContentSlugMap } from '../options'
import { removeLocalePrefix } from '../redirects/rules'
import { getSearchableRegistrations } from '../search/registry'
import { createRedirectRules } from './redirect-rules'

/**
 * Returns the path of a rule's destination in `locale`, as its collection
 * registered for search, from the document as it is now. A registration
 * that builds its row's path (`toRow`) reads the document at depth 1.
 */
export const resolveReferencePath = async (
  payload: Payload,
  { relationTo: collection, value }: { relationTo: string; value: unknown },
  locale: string,
): Promise<string | undefined> => {
  const locales = getSiteLocaleCodes(payload)
  const entry = getSearchableRegistrations(payload).find(
    (candidate) => candidate.collection === collection,
  )
  // The rules are read at depth 1, so the destination has its current path;
  // a bare id, or a document whose path needs its relationships, is read
  // once, uncached, since the rules themselves are the cached read.
  const document = (
    typeof value === 'object' && value !== null && !entry?.toRow
      ? value
      : await payload
          .findByID({
            collection: collection as CollectionSlug,
            depth: entry?.toRow ? 1 : 0,
            disableErrors: true,
            id: (typeof value === 'object' && value !== null
              ? (value as { id: number | string }).id
              : value) as number | string,
            overrideAccess: true,
          })
          .catch(() => null)
  ) as null | Record<string, unknown>
  if (!document) return undefined
  const address =
    entry?.toRow?.(document).slug ??
    document[entry?.addressField ?? 'slug'] ??
    document.slug
  if (typeof address !== 'string') return undefined
  return entry
    ? entry.href(locales, address, locale)
    : localizeHref(
        locales,
        `${collection === getContentSlugMap(payload).pages ? '' : `/${collection}`}/${address}`,
        locale,
      )
}

export interface RedirectsProps {
  /** Whether to render nothing instead of a 404 when no rule matches. */
  disableNotFound?: boolean
  locale: string
  /** The locale-prefixed path being served. */
  url: string
}

/**
 * Returns the `Redirects` server component, which applies the redirect
 * rules to the path being served: a matching rule redirects, and otherwise
 * the page continues (`disableNotFound`) or 404s.
 *
 * A rule's `from` is stored without a locale, so the request's path is
 * matched without its own and the destination gets the request's locale.
 * A rule to a document finds its current path, so a document that moves
 * again is still reached in one hop. A rule of type `308` is a permanent
 * redirect, any other a temporary one (307).
 *
 * Next's navigation is imported where it is used, by its bare name. Turbopack
 * swaps `next/navigation` for its server form by that name alone, and with
 * the file named (`next/navigation.js`) a route handler that reaches this
 * module does not build. Plain Node, which does not find the bare name,
 * still loads the module this way.
 */
export const createRedirects = (getPayload: () => Promise<Payload>) => {
  const { getCachedRedirects } = createRedirectRules(getPayload)

  return async function Redirects({
    disableNotFound,
    locale,
    url,
  }: RedirectsProps) {
    // oxlint-disable-next-line no-restricted-imports -- Next's bundler swaps this module by its bare name
    const navigation = await import('next/navigation')
    const payload = await getPayload()
    const locales = getSiteLocaleCodes(payload)
    const redirects = await getCachedRedirects()()
    const path = removeLocalePrefix(url, locale)

    const redirectItem = redirects.find((redirect) => redirect.from === path)

    if (redirectItem) {
      const go =
        redirectItem.type === '308'
          ? navigation.permanentRedirect
          : navigation.redirect
      if (redirectItem.to?.type === 'custom' && redirectItem.to.url) {
        go(
          localizeHref(locales, redirectItem.to.url, locale) ??
            redirectItem.to.url,
        )
      }

      const reference = redirectItem.to?.reference
      if (reference?.relationTo && reference.value) {
        const redirectUrl = await resolveReferencePath(
          payload,
          reference as { relationTo: string; value: unknown },
          locale,
        )
        if (redirectUrl) go(redirectUrl)
      }
    }

    if (disableNotFound) return null

    return navigation.notFound()
  }
}
