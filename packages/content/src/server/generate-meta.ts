import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'

import type { DefaultDocumentIDType, Payload } from 'payload'

import { getSiteCountry } from '@pravahaone/shared'
import {
  getDefaultLocale,
  getSiteLocaleCodes,
} from '@pravahaone/shared/payload'

import { getContentSlugMap } from '../options'
import { findSearchableEntry } from '../search/searchable-entries'
import type { LegalDocument, Media, Page, Post } from '../types'
import { getCanonicalLocale } from './canonical-locale'
import { buildFeedPath } from './feeds'
import { mergeOpenGraph } from './merge-open-graph'
import { formatOpenGraphLocale, getAlternateLocales } from './open-graph-locale'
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

/** The hero types that show their media, as the hero's own fields say. */
const MEDIA_HERO_TYPES: readonly unknown[] = ['highImpact', 'mediumImpact']

/**
 * Returns the document's own lead picture: what a page's hero shows, its
 * image or the poster of its video, or another document's `heroImage` or
 * `cover`; undefined where it has none. A hero whose type shows no media
 * still holds what it had, hidden in the panel, and shares none of it.
 */
const getLeadImage = (doc: MetaDocument | null) => {
  if (doc && 'hero' in doc && doc.hero) {
    const { media, posterImage, type } = doc.hero
    if (!MEDIA_HERO_TYPES.includes(type)) return undefined
    return typeof media === 'object' && media?.mimeType?.startsWith('video/')
      ? posterImage
      : media
  }
  const { cover, heroImage } = (doc ?? {}) as Partial<
    Record<'cover' | 'heroImage', DefaultDocumentIDType | Media | null>
  >
  return heroImage ?? cover
}

/**
 * Returns what `og:image:width`, `og:image:height` and `og:image:alt` say
 * of an uploaded image: the measures of its `og` size where the app's media
 * has one, since that is the file `getImageURL` names, else the upload's
 * own, and the upload's alt text. A value the upload lacks is left out.
 */
const describeUpload = (image: Media) => {
  const { alt, variants } = image as {
    alt?: null | string
    variants?: {
      og?: {
        height?: null | number
        url?: null | string
        width?: null | number
      }
    }
  }
  const { height, width } = variants?.og?.url ? variants.og : image
  return {
    ...(alt ? { alt } : {}),
    ...(height && width ? { height, width } : {}),
  }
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

/**
 * Returns what Open Graph says of an article: its `type`, the time it was
 * published and the time it last changed, each where the document has it.
 */
const describeArticle = (doc: MetaDocument | null) => {
  const { publishedAt, updatedAt } = (doc ?? {}) as {
    publishedAt?: null | string
    updatedAt?: null | string
  }
  return {
    type: 'article' as const,
    ...(publishedAt ? { publishedTime: publishedAt } : {}),
    ...(updatedAt ? { modifiedTime: updatedAt } : {}),
  }
}

/**
 * What `generateMeta` reads of a document: its slug, its `meta` group and its
 * lead picture.
 */
export type MetaDocument =
  | Partial<LegalDocument>
  | Partial<Page>
  | Partial<Post>
  | {
      cover?: DefaultDocumentIDType | Media | null
      heroImage?: DefaultDocumentIDType | Media | null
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

    const country = getSiteCountry(payload)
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

    // The editor's image, then the document's own lead picture, then the
    // site's share image; nothing is written back. A collection built with
    // `image: false` has no `meta.image` key.
    const editorImage =
      doc?.meta && 'image' in doc.meta ? doc.meta.image : undefined

    const shareImage = [editorImage, getLeadImage(doc), identity.image].find(
      (image): image is Media => Boolean(getImageURL(payload, image)),
    )
    const ogImage = getImageURL(payload, shareImage)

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

    // The locale whose words the page shows: its own, or the one it falls
    // back to where the document was never written in it.
    const canonicalLocale = await getCanonicalLocale({
      collection,
      doc,
      locale,
      payload,
    })
    const canonical = canonicalURL({
      collection,
      locale: canonicalLocale,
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
          images:
            shareImage && ogImage
              ? [{ url: ogImage, ...describeUpload(shareImage) }]
              : undefined,
          // The locale of the page's words and the other locales the
          // document is published in, each as Open Graph writes a locale,
          // in the app's country where the locale names none.
          alternateLocale: doc
            ? (
                await getAlternateLocales({
                  collection,
                  doc,
                  locale: canonicalLocale,
                  payload,
                })
              ).map((code) => formatOpenGraphLocale(code, country))
            : undefined,
          locale: formatOpenGraphLocale(canonicalLocale, country),
          title,
          url: canonical,
          // A post is an article, with its dates. Every other document is
          // a website, a page with a publish date of its own included.
          ...(collection === getContentSlugMap(payload).posts
            ? describeArticle(doc)
            : {}),
        },
        siteName,
      }),
      title,
    }
  }
}
