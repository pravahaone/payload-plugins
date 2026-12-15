import type { BasePayload } from 'payload'

import { buildPublishedWhere } from '@pravahaone/shared/payload'

import { getContentSlugMap } from '../../options'
import { getSlug } from '../../slugs'

/**
 * Returns the terms in force: the published terms document's `version`,
 * null where it has none, and the id of its published version in Payload's
 * versions, which keep every one, so an acceptance points at the exact
 * text. Returns null when no terms document is published.
 *
 * It asks for published documents (`buildPublishedWhere`), since
 * `draft: false` only decides whether a draft's text overlays the result,
 * not whether an unpublished document is returned.
 */
export const getTermsVersion = (
  payload: BasePayload,
): Promise<null | { version: null | string; versionId: number | string }> =>
  getPublishedLegalVersion(payload, 'terms')

/**
 * Returns the version of the published privacy policy, for a consent to
 * record; null when there is none.
 */
export const getPrivacyVersion = async (
  payload: BasePayload,
): Promise<null | string> =>
  (await getPublishedLegalVersion(payload, 'privacy'))?.version ?? null

const getPublishedLegalVersion = async (
  payload: BasePayload,
  type: 'privacy' | 'terms',
): Promise<null | { version: null | string; versionId: number | string }> => {
  const collection = getSlug(getContentSlugMap(payload), 'legalDocuments')
  const result = (await payload.findOne({
    collection,
    depth: 0,
    draft: false,
    overrideAccess: true,
    select: { version: true },
    where: {
      and: [
        { type: { equals: type } },
        buildPublishedWhere(payload, collection),
      ],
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
