import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest } from 'payload'

import { siteEmailContext } from '@pravahaone/payload-messaging/server'
import {
  formatDateTime,
  formattingLocale,
  idOf,
  siteCountryOf,
} from '@pravahaone/shared'
import { defaultLocaleOf } from '@pravahaone/shared/payload'

import {
  reservationEmailMessages,
  type ReservationEmailMessages,
} from '../../email/messages'
import { eventPlace } from '../../lib/event-place'
import { scanPath, ticketLinkPath } from '../../lib/routes'
import { EVENTS_SLUG, LOCATIONS_SLUG } from '../../slugs'
import type { Event, Registration } from '../../types'
import { guestLocale } from '../guest-locale'
import { computeTicketCode, ticketLinkKey } from '../ticket-code'
import { placeZone } from '../time-zone'

/**
 * What a ticket's wallet pass says, whichever wallet carries it: the
 * guest's ticket in the guest's language, its times written on the
 * venue's clock as the confirmation is, and the QR the desk scans.
 */
export type TicketPass = {
  code: string
  /** The site's palette, as hex. */
  colors: { background: string; foreground: string; label: string }
  checkInCode: null | string
  event: { id: string; title: string }
  /** How many people the ticket admits: its holder and their party. */
  guests: number
  holder: string
  /** The registration messages' own labels, in `locale`. */
  labels: ReservationEmailMessages['labels']
  locale: string
  /** The site's name in `locale`. */
  organization: string
  /** The URL the QR carries: the code, with no locale (`scanPath`). */
  scanUrl: string
  /** Each session attended, in order, with its moment written for the guest. */
  sessions: {
    end: string
    label?: null | string
    place?: null | string
    start: string
    text: string
  }[]
  /** The ticket's page, with the key that opens it without a session. */
  ticketUrl: string
  /** The venue's zone, whose clock the sessions are on: the site's where the venue could not be read. */
  timeZone: string
  venue: null | { name: string }
}

/**
 * The pass for a registration, read in its guest's language. `registration` is
 * read at depth 1, so its member, when it has one, is there to name.
 */
export const ticketPass = async ({
  payload,
  req,
  registration,
}: {
  payload: Payload
  req?: PayloadRequest
  registration: Registration
}): Promise<TicketPass> => {
  const locale = guestLocale(payload, registration)
  const event = (await payload.findByID({
    collection: EVENTS_SLUG,
    depth: 0,
    fallbackLocale: defaultLocaleOf(payload) as never,
    id: idOf(registration.event),
    locale: locale as never,
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as Event
  const locationId = idOf(event.location)
  const location = locationId
    ? await payload
        .findByID({
          collection: LOCATIONS_SLUG,
          depth: 0,
          fallbackLocale: defaultLocaleOf(payload) as never,
          id: locationId,
          locale: locale as never,
          overrideAccess: true,
          req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
          select: { name: true, timeZone: true },
        })
        .catch(() => null)
    : null
  const timeZone = placeZone(payload, location)
  // The venue before the location, as the page names it.
  const { heldAt } = eventPlace({
    location: location as null | { name: string },
    venue: event.venue,
  })
  const { messages, site, theme } = await siteEmailContext(payload, locale)
  const member =
    typeof registration.customer === 'object' && registration.customer
      ? registration.customer
      : null
  const holder = member
    ? member.name || member.email
    : [registration.guest?.honorific, registration.guest?.name]
        .filter(Boolean)
        .join(' ')
  const code = computeTicketCode(payload.secret, registration.id)
  const placeOf = (id: string) =>
    event.sessions?.find((each) => each.id === id)?.place
  const sessions = [...(registration.sessions ?? [])]
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((session) => ({
      end: session.endTime,
      label: session.label,
      place: placeOf(session.session),
      start: session.startTime,
      text: formatDateTime(
        session.startTime,
        formattingLocale(locale, siteCountryOf(payload)),
        timeZone,
        {
          dateStyle: 'full',
          timeStyle: 'short',
        },
      ),
    }))
  return {
    code,
    colors: {
      background: theme.colors.surface,
      foreground: theme.colors.ink,
      label: theme.colors['ink-muted'],
    },
    checkInCode: registration.checkInCode ?? null,
    event: { id: String(event.id), title: event.title },
    guests: 1 + (registration.party ?? []).length,
    holder,
    labels: reservationEmailMessages(locale, messages).labels,
    locale,
    organization: site.name,
    scanUrl: `${payload.config.serverURL}${scanPath(code)}`,
    sessions,
    ticketUrl: `${payload.config.serverURL}${ticketLinkPath(locale, code, ticketLinkKey(payload.secret, code))}`,
    timeZone,
    venue: heldAt ? { name: heldAt } : null,
  }
}
