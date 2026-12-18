import { APIError, type CollectionBeforeDeleteHook } from 'payload'

import { getId } from '@pravahaone/shared'

import { EVENTS_SLUG } from '../slugs'

/**
 * Refuses to delete a location that an event names, saying how many: the
 * event would lose its place, and its next save would move its sessions to
 * the site's time zone and their guests with them, which a change of zone
 * does only with leave to make one. An event names a location in its newest
 * version, a draft not yet published included, or in its published record;
 * a location that only an older draft names can be deleted.
 */
export const assertNoEventsAtLocation: CollectionBeforeDeleteHook = async ({
  id,
  req,
}) => {
  const { docs } = await req.payload.findVersions({
    collection: EVENTS_SLUG,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { parent: true },
    where: {
      and: [
        { latest: { equals: true } },
        { 'version.location': { equals: id } },
      ],
    },
  })
  const newest = [...new Set(docs.map(({ parent }) => String(getId(parent))))]
  const { totalDocs: published } = await req.payload.count({
    collection: EVENTS_SLUG,
    overrideAccess: true,
    req,
    where: {
      and: [
        { location: { equals: id } },
        { _status: { equals: 'published' } },
        ...(newest.length > 0 ? [{ id: { not_in: newest } }] : []),
      ],
    },
  })
  const totalDocs = newest.length + published
  if (totalDocs > 0) {
    // server-string: staff deleting a location in the admin, worded by req.t
    throw new APIError(
      req.t(
        'reservation:events.locationDeleteRefused' as never,
        { count: totalDocs } as never,
      ),
      409,
    )
  }
}
