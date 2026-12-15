import type { CollectionSlug, PayloadRequest } from 'payload'

import {
  mergeGuestSuggestions,
  type GuestSuggestion,
} from '../lib/guest-suggestions'
import { getReservationOptions } from '../options'
import { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

type PartyRow = {
  ageGroup?: null | string
  gender?: null | string
  name?: null | string
}

/**
 * Returns the guests the signed-in member may add to a booking: the people
 * `relatedPeople` returns for them, then the names they gave on their own
 * earlier registrations and stays, newest first, each once. Nothing is stored;
 * a visitor gets none.
 */
export const getGuestSuggestions = async (
  req: PayloadRequest,
): Promise<GuestSuggestion[]> => {
  if (!req.user) return []
  const { payload } = req
  const options = getReservationOptions(payload)
  const collections: CollectionSlug[] = options.stays
    ? [REGISTRATIONS_SLUG, RESERVATIONS_SLUG]
    : [REGISTRATIONS_SLUG]
  const bookings = (
    await Promise.all(
      collections.map(
        async (collection) =>
          (
            await payload.find({
              collection,
              depth: 0,
              overrideAccess: true,
              pagination: false,
              req,
              select: { createdAt: true, party: true } as never,
              where: { customer: { equals: req.user!.id } },
            })
          ).docs as { createdAt: string; party?: null | PartyRow[] }[],
      ),
    )
  )
    .flat()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const earlier = bookings.flatMap(
    (booking): Omit<GuestSuggestion, 'account'>[] =>
      (booking.party ?? []).flatMap((row) =>
        row.name?.trim()
          ? [
              {
                ...(row.ageGroup === 'adult' || row.ageGroup === 'minor'
                  ? { ageGroup: row.ageGroup as 'adult' | 'minor' }
                  : {}),
                ...(row.gender ? { gender: row.gender } : {}),
                name: row.name,
              },
            ]
          : [],
      ),
  )
  return mergeGuestSuggestions(await options.relatedPeople(req), earlier)
}
