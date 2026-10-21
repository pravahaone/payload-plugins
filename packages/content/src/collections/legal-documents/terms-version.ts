import type { BasePayload } from 'payload'

import { publishedWhere } from '@pravahaone/shared/payload'

import { contentSlugsOf } from '../../options'
import { slugOf } from '../../slugs'

/**
 * The version of the terms in force: the published terms document's.
 * Published is asked for (`publishedWhere`), since `draft: false` only says
 * whether a draft's words overlay the result, not whether an unpublished
 * document is returned. Consent is never recorded to text the public cannot
 * read, and a terms document saved and not yet published prompts nobody.
 */
export const publishedTermsVersion = async (
  payload: BasePayload,
): Promise<null | string> => {
  const collection = slugOf(contentSlugsOf(payload), 'legalDocuments')
  const result = await payload.find({
    collection,
    depth: 0,
    draft: false,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    select: { version: true },
    where: {
      and: [{ type: { equals: 'terms' } }, publishedWhere(payload, collection)],
    },
  })
  const version = (result.docs[0] as undefined | { version?: unknown })?.version
  return typeof version === 'string' ? version : null
}
