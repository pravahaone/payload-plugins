import type { CollectionBeforeChangeHook } from 'payload'

import { idOf } from '@pravahaone/shared'

import { liveWallOf } from '../access'
import type { PublicationEntry, PublicationFile } from '../types'

/**
 * Copies the publication's `access` value to an entry or a file at every
 * save: its value while it is published, else null. Read access is then
 * decided on the document alone, which is all the file route has.
 */
export const copyAccess: CollectionBeforeChangeHook<
  PublicationEntry | PublicationFile
> = async ({ data, req }) => {
  const publicationId = idOf(data.publication)
  if (!publicationId) return data
  data.access = (await liveWallOf(req, publicationId))
    .access as typeof data.access
  return data
}
