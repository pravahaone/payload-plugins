import { notFound, permanentRedirect, redirect } from 'next/navigation'

import type { CollectionSlug, Payload } from 'payload'

import { siteLocaleCodesOf } from '@pravahaone/shared/payload'

import { localizeHref } from '../lib/localize-href'
import { contentSlugsOf } from '../options'
import { unprefixed } from '../redirects/rules'
import { searchableOf } from '../search/registry'
import { createRedirectRules } from './redirect-rules'

/**
 * The site address of a rule's destination in `locale`: by the address its
 * collection registered for search, the document read as it is now. A
 * registration that builds its row's address (`toRow`, an entry's
 * `<publication slug>/<path>`) reads the document at depth 1 for it.
 */
export const addressOfReference = async (
  payload: Payload,
  { relationTo: collection, value }: { relationTo: string; value: unknown },
  locale: string,
): Promise<string | undefined> => {
  const locales = siteLocaleCodesOf(payload)
  const entry = searchableOf(payload).find(
    (candidate) => candidate.collection === collection,
  )
  // The rules are read at depth 1, so the destination is populated with
  // the address it has now; a bare id, or a document whose address needs
  // its relationships, is read once, uncached, since the rules themselves
  // are the cached read.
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
        `${collection === contentSlugsOf(payload).pages ? '' : `/${collection}`}/${address}`,
        locale,
      )
}

export interface RedirectsProps {
  /** Render nothing rather than 404 when no redirect matches: for pages that exist. */
  disableNotFound?: boolean
  locale: string
  /** The locale-prefixed path being served. */
  url: string
}

/**
 * A server component that applies the redirect rules to the path being
 * served: a matching rule redirects, and otherwise the page either continues
 * (`disableNotFound`) or 404s. Bound to the site's Payload by
 * `contentServer`.
 *
 * A rule's `from` is stored without a locale, so the request's path is
 * matched without its own, and the destination is
 * given the request's locale: one rule serves every language. A rule to a
 * document reaches it wherever it is now, by the address its collection
 * registered; the rule stores no address, so a document that
 * moves again is still reached in one hop. A rule of type `308` is served as
 * a permanent redirect (308), any other as a temporary one (307).
 */
export const createRedirects = (getPayload: () => Promise<Payload>) => {
  const { getCachedRedirects } = createRedirectRules(getPayload)

  return async function Redirects({
    disableNotFound,
    locale,
    url,
  }: RedirectsProps) {
    const payload = await getPayload()
    const locales = siteLocaleCodesOf(payload)
    const redirects = await getCachedRedirects()()
    const path = unprefixed(url, locale)

    const redirectItem = redirects.find((redirect) => redirect.from === path)

    if (redirectItem) {
      const go = redirectItem.type === '308' ? permanentRedirect : redirect
      if (redirectItem.to?.type === 'custom' && redirectItem.to.url) {
        go(
          localizeHref(locales, redirectItem.to.url, locale) ??
            redirectItem.to.url,
        )
      }

      const reference = redirectItem.to?.reference
      if (reference?.relationTo && reference.value) {
        const redirectUrl = await addressOfReference(
          payload,
          reference as { relationTo: string; value: unknown },
          locale,
        )
        if (redirectUrl) go(redirectUrl)
      }
    }

    if (disableNotFound) return null

    notFound()
  }
}
