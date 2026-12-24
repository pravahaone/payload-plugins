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

/**
 * Returns the path a request for `href` asks, without a query or a last
 * slash; undefined for another site's address.
 */
const toAskedPath = (href: string, origin: string): string | undefined => {
  const base = origin || 'http://localhost'
  try {
    const parsed = new URL(href, base)
    if (parsed.origin !== new URL(base).origin) return undefined
    return parsed.pathname.replace(/(?<=.)\/+$/, '')
  } catch {
    return undefined
  }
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
 * redirect, any other a temporary one (307). A rule back to the path asked
 * for, at once or by way of other rules, is passed over, as if there were
 * none.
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
      const send =
        redirectItem.type === '308'
          ? navigation.permanentRedirect
          : navigation.redirect
      // Never back to the path asked for: with a query, a last slash or the
      // site's own address it comes back here, and goes round for ever.
      const origin = payload.config.serverURL
      const asked = toAskedPath(url, origin)
      // A destination without a language is given the visitor's by the proxy.
      const bare = (at: string) => {
        const first = at.split('/')[1] ?? ''
        return locales.includes(first) ? at.slice(first.length + 1) || '/' : at
      }
      const isAsked = (at: string) =>
        asked !== undefined &&
        (bare(at) === at ? at === bare(asked) : at === asked)
      const getDestination = async ({ to }: (typeof redirects)[number]) => {
        if (to?.type === 'custom' && to.url) {
          return localizeHref(locales, to.url, locale) ?? to.url
        }
        return to?.reference?.relationTo && to.reference.value
          ? resolveReferencePath(
              payload,
              to.reference as { relationTo: string; value: unknown },
              locale,
            )
          : undefined
      }
      // The rules are followed from the destination on, each path once.
      const leadsBack = async (to: string) => {
        const passed = new Set<string>()
        let at = toAskedPath(to, origin)
        while (at !== undefined && !passed.has(at)) {
          if (isAsked(at)) return true
          passed.add(at)
          const from = bare(at)
          const next = redirects.find((redirect) => redirect.from === from)
          const href = next && (await getDestination(next))
          at = href ? toAskedPath(href, origin) : undefined
        }
        return false
      }
      const to = await getDestination(redirectItem)
      if (to && !(await leadsBack(to))) send(to)
    }

    if (disableNotFound) return null

    return navigation.notFound()
  }
}
