import { notFound, redirect } from 'next/navigation'

import type { Payload } from 'payload'

import { siteLocaleCodesOf } from '@pravahaone/shared/payload'

import { localizeHref } from '../lib/localize-href'
import { contentSlugsOf } from '../options'
import { unprefixed } from '../redirects/rules'
import { searchableOf } from '../search/registry'
import { createRedirectRules } from './redirect-rules'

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
 * moves again is still reached in one hop.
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
      if (redirectItem.to?.type === 'custom' && redirectItem.to.url) {
        redirect(
          localizeHref(locales, redirectItem.to.url, locale) ??
            redirectItem.to.url,
        )
      }

      const reference = redirectItem.to?.reference
      if (reference?.relationTo && reference.value) {
        const collection = reference.relationTo
        // The rules are read at depth 1, so the destination is populated
        // with the address it has now; a bare id is read once, uncached,
        // since the rules themselves are the cached read.
        const document = (
          typeof reference.value === 'object'
            ? reference.value
            : await payload
                .findByID({
                  collection,
                  depth: 0,
                  disableErrors: true,
                  id: reference.value,
                  overrideAccess: true,
                })
                .catch(() => null)
        ) as null | Record<string, unknown>
        const entry = searchableOf(payload).find(
          (candidate) => candidate.collection === collection,
        )
        const address =
          document?.[entry?.addressField ?? 'slug'] ?? document?.slug
        const redirectUrl =
          typeof address === 'string'
            ? entry
              ? entry.href(locales, address, locale)
              : localizeHref(
                  locales,
                  `${collection === contentSlugsOf(payload).pages ? '' : `/${collection}`}/${address}`,
                  locale,
                )
            : undefined

        if (redirectUrl) redirect(redirectUrl)
      }
    }

    if (disableNotFound) return null

    notFound()
  }
}
