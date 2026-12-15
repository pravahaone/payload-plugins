import type { CollectionBeforeChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'

import { PROMOTION_REASONS } from '../server/promotion'
import { getHeldSeats } from '../server/registration-placement'
import { EVENTS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

const AUTOMATIC: readonly string[] = Object.values(PROMOTION_REASONS)

type Attended = { label?: null | string; session: string; startTime: string }

/**
 * Sets the `override` group whenever `overrideReason` is recorded on a
 * registration placed over capacity or promoted from the waitlist: who recorded
 * it (nobody when the plugin promoted it), when, and for each session the seats
 * already held and its capacity at that moment, read in the write's
 * transaction. Field access keeps a request from writing the group, and this
 * hook runs after it. Clearing the reason clears the group.
 */
export const setOverride: CollectionBeforeChangeHook<Registration> = async ({
  data,
  originalDoc,
  req,
}) => {
  if (!data || !('overrideReason' in data)) return data
  const reason = data.overrideReason ?? null
  if (reason === (originalDoc?.overrideReason ?? null)) return data
  if (!reason) return { ...data, override: { at: null, by: null, seats: [] } }

  const eventId = getId(data.event ?? originalDoc?.event)
  const event = eventId
    ? ((await req.payload
        .findByID({
          collection: EVENTS_SLUG,
          id: eventId,
          depth: 0,
          overrideAccess: true,
          req,
        })
        .catch(() => null)) as Event | null)
    : null
  const held = event
    ? await getHeldSeats({ event, payload: req.payload, req })
    : new Map<string, number>()
  const attended = (data.sessions ?? originalDoc?.sessions ?? []) as Attended[]
  const seats = attended.map((row) => {
    const session = event?.sessions?.find((each) => each.id === row.session)
    return {
      capacity: session?.capacity ?? null,
      held: held.get(row.session) ?? 0,
      label: row.label || session?.label || row.startTime,
      session: row.session,
    }
  })
  return {
    ...data,
    override: {
      at: new Date().toISOString(),
      by: AUTOMATIC.includes(reason) ? null : (req.user?.id ?? null),
      seats,
    },
  }
}
