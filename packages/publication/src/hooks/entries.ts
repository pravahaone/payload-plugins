import { isolateObjectProperty, type CollectionAfterChangeHook } from 'payload'

import { idOf } from '@pravahaone/shared'
import { sideEffectsDisabled } from '@pravahaone/shared/payload'

import { queueEpubForPublication } from '../jobs/queue'
import { PUBLICATIONS_SLUG } from '../slugs'
import type { Publication, PublicationEntry } from '../types'

/**
 * A change to a published entry makes the publication's generated ePub
 * stale. The publication is marked, not regenerated: the download is
 * withheld until the next generation rather than served silently out of
 * date. Publishing the entry queues that generation.
 */
export const markPublicationStale: CollectionAfterChangeHook<
  PublicationEntry
> = async ({ doc, previousDoc, req }) => {
  if (sideEffectsDisabled(req.context, 'publicationSkip')) return doc
  const publicationId = idOf(doc.publication)
  if (!publicationId) return doc
  const published =
    doc._status === 'published' || previousDoc?._status === 'published'
  if (!published) return doc

  // Read as the module's type: a site with no generated types gets the
  // fallback rather than Payload's untyped document.
  const publication = (await req.payload.update({
    collection: PUBLICATIONS_SLUG,
    id: publicationId,
    data: { epubStale: true },
    context: { publicationSkip: true },
    // Nothing populated: a populate runs on the outer request, past the
    // isolated context.
    depth: 0,
    overrideAccess: true,
    req: isolateObjectProperty(req, 'context'),
  })) as Publication

  if (doc._status === 'published') {
    await queueEpubForPublication(req.payload, publication, req)
  }
  return doc
}
