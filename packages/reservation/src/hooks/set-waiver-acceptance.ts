import type { CollectionBeforeChangeHook } from 'payload'

import { getId } from '@pravahaone/shared'
import {
  createRefusalError,
  getDefaultLocale,
  isSiteLocale,
} from '@pravahaone/shared/payload'

import { ensureEventWaiverFrozen, resolveEventWaiver } from '../server/waiver'
import { EVENTS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'

type Acceptance = {
  accepted?: boolean | null
  acceptedAt?: null | string
  acceptedBy?: unknown
  hash?: null | string
  locale?: null | string
  snapshot?: unknown
}

/**
 * Requires a registration to accept its event's waiver where the event asks for
 * one (`resolveEventWaiver`), and records the acceptance. When the flag turns
 * on (on create, on a reopened registration, or when staff set it for a hosted
 * guest), it freezes the event's waiver if not yet frozen and records the time,
 * the acting user, the language read and the wording's hash. Field access keeps
 * a member from writing these, and this hook runs after it.
 * `context.restampWaiver` marks a reopened registration that accepted again.
 */
export const setWaiverAcceptance: CollectionBeforeChangeHook<
  Registration
> = async ({ context, data, operation, originalDoc, req }) => {
  if (!data) return data
  const next = (data.waiver ?? {}) as Acceptance
  const previous = (originalDoc?.waiver ?? null) as Acceptance | null
  const accepted = next.accepted ?? previous?.accepted ?? false

  const turnedOn =
    accepted &&
    (operation === 'create' ||
      !previous?.accepted ||
      Boolean(context?.restampWaiver))
  if (!turnedOn && !(operation === 'create' && !accepted)) return data

  const eventId = getId(data.event ?? originalDoc?.event)
  const event = (await req.payload.findByID({
    collection: EVENTS_SLUG,
    id: eventId as number | string,
    depth: 0,
    overrideAccess: true,
    req,
  })) as Event
  // An event that asks for no waiver records no acceptance.
  if (!(await resolveEventWaiver(req, event))) {
    return { ...data, waiver: { accepted: false } }
  }
  if (!accepted) {
    throw createRefusalError(
      400,
      'reservation.refusals.waiverNeeded',
      'The waiver must be accepted to register for this event.',
    )
  }
  // A validation saves nothing, so it freezes no waiver and stamps nothing.
  if (operation === 'validate') return data
  const snapshot = (await ensureEventWaiverFrozen(req, event))!
  const locale = isSiteLocale(req.payload, next.locale)
    ? next.locale
    : getDefaultLocale(req.payload)

  return {
    ...data,
    waiver: {
      ...next,
      accepted: true,
      acceptedAt: new Date().toISOString(),
      acceptedBy:
        req.user?.id ?? data.customer ?? originalDoc?.customer ?? null,
      hash: snapshot.hash,
      locale,
      snapshot: snapshot.id,
    },
  }
}
