import type { CollectionBeforeChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'

import { getPublishedPublicationAccess } from '../access'
import type { PublicationEntry, PublicationFile } from '../types'

/**
 * Copies the publication's `access` value to an entry or a file at every
 * save: its value while it is published, else null. Read access is then
 * decided on the document alone, which is all the file route has.
 */
export const syncAccessFromPublication: CollectionBeforeChangeHook<
  PublicationEntry | PublicationFile
> = async ({ data, req }) => {
  const publicationId = getId(data.publication)
  if (!publicationId) return data
  data.access = (await getPublishedPublicationAccess(req, publicationId))
    .access as typeof data.access
  return data
}
