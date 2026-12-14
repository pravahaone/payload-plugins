import type { BasePayload } from 'payload'

import { publishedWhere } from '@pravahaone/shared/payload'

import { contentSlugsOf } from '../../options'
import { slugOf } from '../../slugs'

/**
 * The terms in force: the published terms document's `version`, `null`
 * where it has none, and the id of its published version in Payload's
 * versions, which keep every one, so an acceptance points at the exact text.
 * Published is asked for (`publishedWhere`), since `draft: false` only says
 * whether a draft's words overlay the result, not whether an unpublished
 * document is returned. Consent is never recorded to text the public cannot
 * read, and a terms document saved and not yet published prompts nobody.
 */
export const publishedTermsVersion = (
  payload: BasePayload,
): Promise<null | { version: null | string; versionId: number | string }> =>
  publishedVersionOf(payload, 'terms')

/** The version of the privacy policy in force, which a newsletter subscription records. */
export const publishedPrivacyVersion = async (
  payload: BasePayload,
): Promise<null | string> =>
  (await publishedVersionOf(payload, 'privacy'))?.version ?? null

const publishedVersionOf = async (
  payload: BasePayload,
  type: 'privacy' | 'terms',
): Promise<null | { version: null | string; versionId: number | string }> => {
  const collection = slugOf(contentSlugsOf(payload), 'legalDocuments')
  const result = (await payload.findOne({
    collection,
    depth: 0,
    draft: false,
    overrideAccess: true,
    select: { version: true },
    where: {
      and: [{ type: { equals: type } }, publishedWhere(payload, collection)],
    },
  })) as null | { id: number | string; version?: unknown }
  if (!result) return null
  const published = await payload.findVersions({
    collection,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    sort: '-updatedAt',
    where: {
      and: [
        { parent: { equals: result.id } },
        { 'version._status': { equals: 'published' } },
      ],
    },
  })
  const versionId = published.docs[0]?.id
  if (versionId === undefined) return null
  const version =
    typeof result.version === 'string' && result.version ? result.version : null
  return { version, versionId }
}
