import { postJson, type Outcome } from '@pravahaone/shared'

import type { RESERVATIONS_SLUG, REGISTRATIONS_SLUG } from '../slugs'

/** Which booking a card is paid for: a registration or a stay. */
export type BookingCollection =
  | typeof RESERVATIONS_SLUG
  | typeof REGISTRATIONS_SLUG

/**
 * Starts paying a booking by card and returns the URL of the processor's hosted
 * checkout, in the page's language. A visitor's registration is paid with its
 * ticket's link key. Refused when nothing is owed, the booking is not the
 * caller's, or no processor is configured.
 */
export const startBookingCheckout = async ({
  collection,
  id,
  key,
  locale,
}: {
  collection: BookingCollection
  id: number | string
  /** The ticket's link key, for a visitor's registration (no account). */
  key?: string
  locale: string
}): Promise<Outcome<{ url: string }>> => {
  const outcome = await postJson<{ url?: string }>(
    `/${collection}/${id}/checkout`,
    'POST',
    { key, locale },
  )
  return outcome.ok && outcome.result?.url
    ? { ok: true, result: { url: outcome.result.url } }
    : { ok: false, refused: outcome.ok ? null : outcome.refused }
}
