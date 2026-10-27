import type { CollectionBeforeChangeHook } from 'payload'

import { idOf } from '@pravahaone/shared'

import { PUBLICATIONS_SLUG } from '../slugs'
import type { PublicationEntry, PublicationFile } from '../types'

/**
 * The publication's `access` value, copied at every save of an entry or a
 * file, so the wall is answered from the document alone: the file route
 * has nothing else to ask.
 */
export const copyAccess: CollectionBeforeChangeHook<
  PublicationEntry | PublicationFile
> = async ({ data, req }) => {
  const publicationId = idOf(data.publication)
  if (!publicationId) return data
  const publication = await req.payload.findByID({
    collection: PUBLICATIONS_SLUG,
    id: publicationId,
    depth: 0,
    overrideAccess: true,
    req,
  })
  data.access = publication.access
  return data
}
