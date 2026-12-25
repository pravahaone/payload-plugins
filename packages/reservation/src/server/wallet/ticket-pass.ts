import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest } from 'payload'

import { buildSiteEmailContext } from '@pravahaone/payload-messaging/server'
import { getFormattingLocale, getId, getSiteCountry } from '@pravahaone/shared'

import {
  getReservationEmailMessages,
  type ReservationEmailMessages,
} from '../../email/messages'
import { getEventVenue } from '../../lib/get-event-venue'
import { buildScanPath, buildTicketLinkPath } from '../../lib/routes'
import { formatSessionTime } from '../../lib/session-days'
import { EVENTS_SLUG, LOCATIONS_SLUG } from '../../slugs'
import type { Event, Registration } from '../../types'
import { getGuestLocale } from '../get-guest-locale'
import { computeTicketCode, computeTicketLinkKey } from '../ticket-code'
import { getLocationTimezone } from '../time-zone'

/**
 * What a ticket's wallet pass says, whichever wallet holds it: the guest's
 * ticket in the guest's language, its times in the venue's time zone as in the
 * confirmation, and the QR code the desk scans.
 */
export type TicketPass = {
  code: string
  /** The app's colors, as hex. */
  colors: { background: string; foreground: string; label: string }
  checkInCode: null | string
  /**
   * The event, with the start of its first session and the end of its last:
   * the same for every guest, whichever sessions each holds.
   */
  event: { end?: string; id: string; start?: string; title: string }
  /** How many people the ticket admits: its holder and their party. */
  guests: number
  holder: string
  /** The registration messages' own labels, in `locale`. */
  labels: ReservationEmailMessages['labels']
  locale: string
  /** The app's name in `locale`. */
  organization: string
  /** The URL the QR code holds: the code, with no locale (`buildScanPath`). */
  scanUrl: string
  /** Each session attended, in order, with its time written for the guest. */
  sessions: {
    end: string
    label?: null | string
    place?: null | string
    start: string
    text: string
  }[]
  /** The ticket's page, with the key that opens it without a session. */
  ticketUrl: string
  /**
   * The venue's time zone, which the sessions are in; the app's where the
   * venue could not be read.
   */
  timezone: string
  venue: null | { name: string }
}

/**
 * Builds the pass for a registration, in its guest's language. `registration`
 * is read at depth 1, so its member, when it has one, is populated.
 */
export const buildTicketPass = async ({
  payload,
  req,
  registration,
}: {
  payload: Payload
  req?: PayloadRequest
  registration: Registration
}): Promise<TicketPass> => {
  const locale = getGuestLocale(payload, registration)
  const event = (await payload.findByID({
    collection: EVENTS_SLUG,
    depth: 0,
    id: getId(registration.event),
    locale: locale as never,
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as Event
  const locationId = getId(event.location)
  const location = locationId
    ? await payload
        .findByID({
          collection: LOCATIONS_SLUG,
          depth: 0,
          id: locationId,
          locale: locale as never,
          overrideAccess: true,
          req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
          select: { name: true, timezone: true },
        })
        .catch(() => null)
    : null
  const timezone = getLocationTimezone(payload, location)
  // The venue before the location, as the page names it.
  const { heldAt } = getEventVenue({
    location: location as null | { name: string },
    venue: event.venue,
  })
  const { messages, site, theme } = await buildSiteEmailContext(payload, locale)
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
  const getSessionPlace = (id: string) =>
    event.sessions?.find((each) => each.id === id)?.place
  const sessions = [...(registration.sessions ?? [])]
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((session) => ({
      end: session.endTime,
      label: session.label,
      place: getSessionPlace(session.session),
      start: session.startTime,
      text: formatSessionTime(
        session,
        getFormattingLocale(locale, getSiteCountry(payload)),
        timezone,
        {
          dateStyle: 'full',
          timeStyle: 'short',
        },
      ),
    }))
  const timed = (event.sessions ?? []).filter(
    (session) => session.startTime && session.endTime,
  )
  const start = timed.map((session) => session.startTime).sort()[0]
  const end = timed
    .map((session) => session.endTime)
    .sort()
    .at(-1)
  return {
    code,
    colors: {
      background: theme.colors.surface,
      foreground: theme.colors.ink,
      label: theme.colors['ink-muted'],
    },
    checkInCode: registration.checkInCode ?? null,
    event: {
      ...(start && end ? { end, start } : {}),
      id: String(event.id),
      title: event.title,
    },
    guests: 1 + (registration.party ?? []).length,
    holder,
    labels: getReservationEmailMessages(locale, messages).labels,
    locale,
    organization: site.name,
    scanUrl: `${payload.config.serverURL}${buildScanPath(code)}`,
    sessions,
    ticketUrl: `${payload.config.serverURL}${buildTicketLinkPath(locale, code, computeTicketLinkKey(payload.secret, code))}`,
    timezone,
    venue: heldAt ? { name: heldAt } : null,
  }
}
