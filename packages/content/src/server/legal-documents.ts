import { unstable_cache } from 'next/cache'

import type { Payload, TypedLocale } from 'payload'

import { publishedWhere } from '@pravahaone/shared/payload'

import { publishedTermsVersion } from '../collections/legal-documents/terms-version'
import { defaultLocaleOf } from '../locales'
import { contentSlugsOf } from '../options'
import { slugOf } from '../slugs'
import { CACHE_TTL_SECONDS } from './cache'

export type LegalDocumentLink = {
  slug: string
  title: string
}

export type LegalDocumentType = 'terms' | 'privacy' | 'cookies'

/**
 * Returns the readers of published legal documents: the footer's link list
 * per locale, a published document's slug by type (none until one is
 * published), and the published terms version. All cached under the tag
 * `legal-documents`.
 */
export const createLegalDocuments = (getPayload: () => Promise<Payload>) => {
  const getLegalDocuments = async (
    locale: string,
  ): Promise<LegalDocumentLink[]> => {
    const payload = await getPayload()
    const collection = slugOf(contentSlugsOf(payload), 'legalDocuments')
    const result = await payload.find({
      collection,
      draft: false,
      depth: 0,
      limit: 50,
      pagination: false,
      locale: locale as TypedLocale,
      fallbackLocale: defaultLocaleOf(payload) as TypedLocale,
      select: { slug: true, title: true },
      sort: 'createdAt',
      overrideAccess: true,
      // `draft: false` reads a document never published too.
      where: publishedWhere(payload, collection, locale),
    })
    return result.docs
      .filter(
        (doc): doc is typeof doc & { slug: string; title: string } =>
          Boolean(doc.slug) && Boolean(doc.title),
      )
      .map(({ slug, title }) => ({ slug, title }))
  }

  const getLegalDocumentSlug = async (
    type: LegalDocumentType,
  ): Promise<null | string> => {
    const payload = await getPayload()
    const collection = slugOf(contentSlugsOf(payload), 'legalDocuments')
    const result = await payload.find({
      collection,
      draft: false,
      depth: 0,
      limit: 1,
      pagination: false,
      select: { slug: true },
      where: {
        and: [{ type: { equals: type } }, publishedWhere(payload, collection)],
      },
      overrideAccess: true,
    })
    return (result.docs[0]?.slug as string | undefined) || null
  }

  const getPublishedTermsVersion = async (): Promise<string | null> =>
    publishedTermsVersion(await getPayload())

  return {
    getCachedLegalDocuments: (locale: string) =>
      unstable_cache(
        async () => getLegalDocuments(locale),
        ['legal-documents', locale],
        { revalidate: CACHE_TTL_SECONDS, tags: ['legal-documents'] },
      ),
    getCachedLegalDocumentSlug: (type: LegalDocumentType) =>
      unstable_cache(
        async () => getLegalDocumentSlug(type),
        ['legal-document-slug', type],
        { revalidate: CACHE_TTL_SECONDS, tags: ['legal-documents'] },
      ),
    getCachedTermsVersion: () =>
      unstable_cache(getPublishedTermsVersion, ['legal-terms-version'], {
        revalidate: CACHE_TTL_SECONDS,
        tags: ['legal-documents'],
      }),
  }
}
