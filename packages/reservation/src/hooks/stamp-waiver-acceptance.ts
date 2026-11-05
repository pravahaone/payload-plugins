import type { CollectionBeforeChangeHook } from 'payload'

import { idOf } from '@pravahaone/shared'
import { refuse } from '@pravahaone/shared/payload'

import { defaultLocaleOf, isSiteLocale } from '../locales'
import { ensureEventWaiverFrozen, eventAskedWaiver } from '../server/waiver'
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
 * A registration exists only with its event's waiver accepted, where the
 * event asks one (`eventAskedWaiver`), and the acceptance is stamped by the module, never by
 * the request: when the flag turns on
 * (on creation, on a reopened registration, or when staff turn it on for a
 * hosted guest), the event's waiver is frozen if it was not yet, and the
 * time, the acting user, the language read and the frozen wording's hash
 * are recorded. Field access keeps a member from writing the stamps; this
 * hook runs after that pass, so what it writes stands.
 * `context.restampWaiver` says a reopened registration accepted again.
 */
export const stampWaiverAcceptance: CollectionBeforeChangeHook<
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

  const eventId = idOf(data.event ?? originalDoc?.event)
  const event = (await req.payload.findByID({
    collection: EVENTS_SLUG,
    id: eventId as number | string,
    depth: 0,
    overrideAccess: true,
    req,
  })) as Event
  // An event that asks no waiver asks nobody to accept one, and the
  // registration records no acceptance.
  if (!(await eventAskedWaiver(req, event))) {
    return { ...data, waiver: { accepted: false } }
  }
  if (!accepted) {
    throw refuse(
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
    : defaultLocaleOf(req.payload)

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
