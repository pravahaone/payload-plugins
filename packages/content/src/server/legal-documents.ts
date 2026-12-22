import { unstable_cache } from 'next/cache.js'

import type { Payload, TypedLocale } from 'payload'

import { buildPublishedWhere } from '@pravahaone/shared/payload'

import { getTermsVersion } from '../collections/legal-documents/terms-version'
import { getContentSlugMap } from '../options'
import { getSlug } from '../slugs'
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
    const collection = getSlug(getContentSlugMap(payload), 'legalDocuments')
    const result = await payload.find({
      collection,
      draft: false,
      depth: 0,
      limit: 50,
      pagination: false,
      locale: locale as TypedLocale,
      select: { slug: true, title: true },
      sort: 'createdAt',
      overrideAccess: true,
      // `draft: false` reads a document never published too.
      where: buildPublishedWhere(payload, collection, locale),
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
    const collection = getSlug(getContentSlugMap(payload), 'legalDocuments')
    const result = await payload.findOne({
      collection,
      draft: false,
      depth: 0,
      select: { slug: true },
      where: {
        and: [
          { type: { equals: type } },
          buildPublishedWhere(payload, collection),
        ],
      },
      overrideAccess: true,
    })
    return (result?.slug as string | undefined) || null
  }

  const getPublishedTermsVersion = async (): Promise<string | null> =>
    (await getTermsVersion(await getPayload()))?.version ?? null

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
