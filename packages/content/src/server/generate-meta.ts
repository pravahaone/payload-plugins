import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import type { DefaultDocumentIDType, Payload } from 'payload'

import {
  getDefaultLocale,
  getSiteLocaleCodes,
} from '@pravahaone/shared/payload'

import { findSearchableEntry } from '../search/searchable-entries'
import type { LegalDocument, Media, Page, Post } from '../types'
import { getCanonicalLocale } from './canonical-locale'
import { buildFeedPath } from './feeds'
import { mergeOpenGraph } from './merge-open-graph'
import { createSiteIdentityReaders } from './site-name'

/**
 * Returns an uploaded media document's absolute URL, its `og` size first
 * where the app's media has one, for `og:image` and JSON-LD alike; null
 * without an upload. An upload whose `mimeType` says it is no image, such as
 * a video, counts as none; one read without its `mimeType` is taken as an
 * image. Where Payload holds no `serverURL`, as on a preview that answers at
 * two addresses, it is the upload's own URL, which the page's metadata base
 * resolves.
 */
export const getImageURL = (
  payload: Payload,
  image?: Media | DefaultDocumentIDType | null,
) => {
  if (!image || typeof image !== 'object' || !('url' in image)) {
    return null
  }
  const { mimeType } = image as { mimeType?: null | string }
  if (mimeType && !mimeType.startsWith('image/')) {
    return null
  }

  // The app's media may have no `og` size, so it is read as optional.
  const { variants } = image as { variants?: { og?: { url?: null | string } } }
  const url = variants?.og?.url ?? image.url ?? ''
  const { serverURL } = payload.config
  return serverURL ? new URL(url, serverURL).toString() : url || null
}

/**
 * Returns one document's absolute URL in its own locale, for `og:url`, from
 * the path the search registry builds (`home` is `/{locale}`); undefined
 * for a page that is no document, where naming the home page would be wrong.
 */
const canonicalURL = ({
  collection,
  locale,
  locales,
  payload,
  slug,
}: {
  collection?: string
  locale: string
  locales: readonly string[]
  payload: Payload
  slug: null | string
}) => {
  const entry = collection
    ? findSearchableEntry(payload, collection)
    : undefined
  if (!entry || !slug) {
    return undefined
  }

  const path = entry.href(locales, slug, locale)

  return path ? `${payload.config.serverURL}${path}` : undefined
}

/** What `generateMeta` reads of a document: its slug and its `meta` group. */
export type MetaDocument =
  | Partial<LegalDocument>
  | Partial<Page>
  | Partial<Post>
  | {
      meta?: null | {
        description?: null | string
        image?: DefaultDocumentIDType | Media | null
        title?: null | string
      }
      slug?: null | string
    }

/** Returns `generateMeta`: a document's page metadata, bound to the app. */
export const createGenerateMeta = (getPayload: () => Promise<Payload>) => {
  const { siteIdentityOf, siteNameOf } = createSiteIdentityReaders(getPayload)
  return async (args: {
    /** The document's collection; a page without one has no canonical URL. */
    collection?: string
    /** The document: the plugin's, or any other with the same `meta` group. */
    doc: MetaDocument | null
    locale?: string
  }): Promise<Metadata> => {
    const payload = await getPayload()
    const locales = getSiteLocaleCodes(payload)
    const defaultLocale = getDefaultLocale(payload)
    const { collection, doc, locale = defaultLocale } = args

    const identity = await siteIdentityOf(locale)
    const siteName = await siteNameOf(locale)
    const siteDescription = identity.description ?? undefined

    // A document's address: its slug, or what its collection says holds it
    // (a page's stored path). It names the canonical URL.
    const addressField = collection
      ? findSearchableEntry(payload, collection)?.addressField
      : undefined
    const address =
      addressField && doc
        ? (doc as Record<string, unknown>)[addressField]
        : undefined
    const slug =
      typeof address === 'string' && address
        ? address
        : typeof doc?.slug === 'string'
          ? doc.slug
          : null

    // The editor's image, else the site's share image; nothing is written
    // back. A collection built with `image: false` has no `meta.image` key.
    const editorImage =
      doc?.meta && 'image' in doc.meta ? doc.meta.image : undefined

    const ogImage =
      getImageURL(payload, editorImage) ?? getImageURL(payload, identity.image)

    // The SEO title, else the document's own (the field its collection names
    // in `admin.useAsTitle`; Payload's default, the id, is no title), then the
    // site's name; the site's name alone for a page that is no document, and
    // for one whose title is the site's name.
    const named = payload.config.collections.find(
      (each) => each.slug === collection,
    )?.admin?.useAsTitle
    const titleField = named === 'id' ? undefined : named
    const ownTitle = titleField
      ? (doc as Record<string, unknown> | null)?.[titleField]
      : undefined
    const pageTitle =
      doc?.meta?.title || (typeof ownTitle === 'string' ? ownTitle : '')
    const title =
      pageTitle && pageTitle.trim() !== siteName
        ? `${pageTitle} | ${siteName}`
        : siteName

    const canonical = canonicalURL({
      collection,
      locale: await getCanonicalLocale({ collection, doc, locale, payload }),
      locales,
      payload,
      slug,
    })

    // A page's `alternates` replaces the layout's, so the site's main feed
    // is named again beside the canonical.
    const t = await getTranslations({ locale, namespace: 'content' })
    return {
      alternates: {
        ...(canonical ? { canonical } : {}),
        types: {
          'application/rss+xml': [
            {
              title: t('feeds.posts', { site: siteName }),
              url: buildFeedPath(locale, 'posts'),
            },
          ],
        },
      },
      description: doc?.meta?.description || siteDescription,
      openGraph: mergeOpenGraph({
        og: {
          description: doc?.meta?.description || siteDescription || '',
          images: ogImage
            ? [
                {
                  url: ogImage,
                },
              ]
            : undefined,
          locale,
          title,
          url: canonical,
        },
        siteName,
      }),
      title,
    }
  }
}
