import {
  isolateObjectProperty,
  type CollectionBeforeChangeHook,
  type CollectionSlug,
} from 'payload'

import { getId } from '@pravahaone/shared'

import { getReservationOptions } from '../options'
import { buildSkipHooksContext } from '../server/skip-hooks'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

type Row = { account?: unknown }

/**
 * Clears, when an account is erased (the profile plugin's `erasedAt` is set),
 * every party member on others' bookings that links to it, in the same write.
 * The party member keeps its name, and the bookings are otherwise unchanged.
 */
export const clearLinksOnErasure: CollectionBeforeChangeHook<{
  erasedAt?: null | string
  id: number | string
}> = async ({ data, operation, originalDoc, req }) => {
  if (operation !== 'update' || !originalDoc) return data
  if (!data.erasedAt || originalDoc.erasedAt) return data
  const id = String(originalDoc.id)
  const collections: CollectionSlug[] = getReservationOptions(req.payload).stays
    ? [REGISTRATIONS_SLUG, RESERVATIONS_SLUG]
    : [REGISTRATIONS_SLUG]
  let cleared = 0
  for (const collection of collections) {
    const { docs } = await req.payload.find({
      collection,
      depth: 0,
      overrideAccess: true,
      pagination: false,
      req,
      select: { party: true } as never,
      where: { 'party.account': { equals: id } },
    })
    for (const booking of docs as { id: number | string; party?: Row[] }[]) {
      await req.payload.update({
        collection,
        context: buildSkipHooksContext(collection),
        data: {
          party: (booking.party ?? []).map((row) =>
            String(getId(row.account)) === id ? { ...row, account: null } : row,
          ),
        } as never,
        depth: 0,
        id: booking.id,
        overrideAccess: true,
        req: isolateObjectProperty(req, 'context'),
      })
      cleared += 1
    }
  }
  // For the erasure's log entry, which names only what was done.
  if (cleared > 0) {
    ;((req.context.erasedAlso ??= []) as string[]).push(
      'links from guest rows on others’ bookings cleared',
    )
  }
  return data
}
