/**
 * Builds an event as an email and lists who is registered for it, for a
 * plugin that sends events by email. This entry imports none of the plugin's
 * config, so an app without the plugin still type-checks code that imports it.
 *
 * @packageDocumentation
 */
import type { Payload, PayloadRequest } from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/email'
import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import {
  formatDateTimeRange,
  getFormattingLocale,
  getId,
  getSiteCountry,
  getSiteTimezone,
} from '@pravahaone/shared'

import { getReservationEmailMessages } from './email/messages'
import { getEventVenue } from './lib/get-event-venue'
import { isWithinRegistrationWindow } from './lib/registration-window'
import { buildEventPath, EVENTS_SEGMENT } from './lib/routes'
import { getSessionDays } from './lib/session-days'
import { REGISTRATIONS_SLUG } from './slugs'
import type { Event, Registration } from './types'

/** An event as an email's content, in the shape a newsletter takes. */
type EventMail = {
  body: unknown
  image?: unknown
  preheader?: string
  subject: string
  webPath?: string
}

const text = (value: string, format = 0) => ({
  detail: 0,
  format,
  mode: 'normal',
  style: '',
  text: value,
  type: 'text',
  version: 1,
})

const paragraph = (...children: object[]) => ({
  children,
  direction: null,
  format: '',
  indent: 0,
  textFormat: 0,
  type: 'paragraph',
  version: 1,
})

/** Returns a "Label: value" paragraph, the label in bold. */
const fact = (label: string, value: string) =>
  paragraph(text(`${label}: `, 1), text(value))

/**
 * Returns an event as an email in `locale`, from the event read in that locale
 * with its location populated: the title as subject, then, above the
 * description, when it is (in its location's time zone, named), where, and a
 * link to register while registration is open. A `reminder` starts with a line
 * that says so. Returns `null` for an event that has ended or is cancelled,
 * whose mail would read as an invitation.
 *
 * The facts are rich-text paragraphs, which every email renderer of a
 * description can lay out.
 */
export const buildEventMail = ({
  event,
  locale,
  payload,
  reminder = false,
}: {
  event: Partial<Event> & { meta?: { description?: null | string } | null }
  locale: string
  payload: Payload
  reminder?: boolean
}): EventMail | null => {
  const over = event.endTime ?? event.startTime
  if (over && new Date(over).getTime() <= Date.now()) return null
  if (event.cancelled) return null
  const strings = getReservationEmailMessages(
    locale,
    getMessagingOptions(payload).messages,
  )
  const title = event.title ?? ''
  const onWeb =
    (event as { newsletter?: { visibility?: unknown } }).newsletter
      ?.visibility !== 'email'
  const { heldAt } = getEventVenue({
    location: event.location as { name: string } | null | undefined,
    venue: event.venue,
  })
  // A mail sent before registration opens still links to the page, which
  // says when it opens.
  const open =
    !event.cancelled &&
    isWithinRegistrationWindow(
      { ...event, registrationOpensAt: null },
      Date.now(),
    )
  const language = getFormattingLocale(locale, getSiteCountry(payload))
  // The days, where every session is all-day.
  const days = getSessionDays(event.sessions ?? [])
  const facts = [
    ...(reminder
      ? [
          paragraph(
            text(formatMessage(locale, strings.announcement.reminder, {})),
          ),
        ]
      : []),
    ...(event.startTime && event.endTime
      ? [
          fact(
            strings.labels.when,
            days
              ? formatDateTimeRange(days.first, days.last, language, 'UTC', {
                  dateStyle: 'long',
                })
              : formatDateTimeRange(
                  event.startTime,
                  event.endTime,
                  language,
                  (
                    event.location as
                      | { timezone?: null | string }
                      | null
                      | undefined
                  )?.timezone || getSiteTimezone(payload),
                ),
          ),
        ]
      : []),
    ...(heldAt ? [fact(strings.labels.where, heldAt)] : []),
    ...(open && onWeb && event.slug
      ? [
          paragraph({
            children: [text(strings.announcement.register)],
            direction: null,
            fields: {
              linkType: 'custom',
              newTab: false,
              url: buildEventPath(locale, event.slug),
            },
            format: '',
            indent: 0,
            type: 'link',
            version: 3,
          }),
        ]
      : []),
  ]
  const description = event.description as
    | { root?: { children?: unknown[] } }
    | null
    | undefined
  return {
    body: {
      root: {
        children: [...facts, ...(description?.root?.children ?? [])],
        direction: null,
        format: '',
        indent: 0,
        type: 'root',
        version: 1,
      },
    },
    image: event.heroImage,
    preheader: event.meta?.description ?? undefined,
    subject: reminder
      ? formatMessage(locale, strings.announcement.reminderSubject, { title })
      : title,
    webPath:
      onWeb && event.slug ? `/${EVENTS_SEGMENT}/${event.slug}` : undefined,
  }
}

/**
 * Returns who holds a registration that is not cancelled for an event: the
 * accounts by id, and the email addresses of guests registered without one.
 */
export const getEventRegistrants = async ({
  event,
  payload,
  req,
}: {
  event: number | string
  payload: Payload
  req?: PayloadRequest
}): Promise<{ accounts: (number | string)[]; emails: string[] }> => {
  const { docs } = (await payload.find({
    // Not typed by the app's collections, which may not include it.
    collection: REGISTRATIONS_SLUG as never,
    depth: 0,
    overrideAccess: true,
    pagination: false,
    req,
    select: { customer: true, guest: { email: true } } as never,
    where: {
      and: [
        { event: { equals: event } },
        { status: { not_equals: 'cancelled' } },
      ],
    },
  })) as unknown as { docs: Pick<Registration, 'customer' | 'guest'>[] }
  return {
    accounts: docs.flatMap(
      (registration) => getId(registration.customer) ?? [],
    ),
    emails: docs.flatMap((registration) => registration.guest?.email ?? []),
  }
}
