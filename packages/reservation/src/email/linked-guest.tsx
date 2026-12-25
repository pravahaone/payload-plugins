import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest } from 'payload'
import { formatAdminURL } from 'payload/shared'

import {
  createEmailKit,
  formatMessage,
  renderEmail,
  type EmailContext,
  type Fact,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  buildSiteEmailContext,
} from '@pravahaone/payload-messaging/server'
import {
  formatDateTime,
  getFormattingLocale,
  getId,
  getSiteCountry,
} from '@pravahaone/shared'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { RESERVATIONS_PATH, REGISTRATIONS_PATH } from '../lib/routes'
import { formatSessionTime, type SessionDays } from '../lib/session-days'
import { getReservationOptions } from '../options'
import { getLocationTimezone } from '../server/time-zone'
import {
  EVENTS_SLUG,
  LOCATIONS_SLUG,
  REGISTRATIONS_SLUG,
  type RESERVATIONS_SLUG,
} from '../slugs'
import type { Event } from '../types'
import { getReservationEmailMessages } from './messages'

type Collection = typeof RESERVATIONS_SLUG | typeof REGISTRATIONS_SLUG

/** A booking as the messages read it, at depth 0. */
type Booking = {
  endTime?: null | string
  event?: unknown
  id: number | string
  location?: unknown
  sessions?: null | (SessionDays & { endTime: string; startTime: string })[]
  startTime?: null | string
}

/** An account as a message to it reads it; a closed one is not found. */
type Account = {
  email?: null | string
  familyName?: null | string
  givenName?: null | string
  memorializedAt?: null | string
  minorRestrictedAt?: null | string
  name?: null | string
  preferredLocale?: null | string
}

const getAccountName = (account: Account): string =>
  account.name?.trim() ||
  [account.givenName, account.familyName].filter(Boolean).join(' ')

/**
 * Returns where and when a booking is, in the reader's language and the
 * location's time zone.
 */
const getBookingFacts = async ({
  booking,
  collection,
  locale,
  payload,
  req,
}: {
  booking: Booking
  collection: Collection
  locale: string
  payload: Payload
  req?: PayloadRequest
}): Promise<{ facts: Fact[]; title: string }> => {
  const strings = getReservationEmailMessages(locale)
  const getDocument = async <T,>(
    slug: string,
    id: unknown,
  ): Promise<null | T> => {
    const found = getId(id)
    if (found === undefined || found === null) return null
    return (await payload
      .findByID({
        collection: slug as typeof EVENTS_SLUG,
        depth: 0,
        id: found,
        locale: locale as never,
        overrideAccess: true,
        req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
      })
      .catch(() => null)) as null | T
  }
  const event =
    collection === REGISTRATIONS_SLUG
      ? await getDocument<Event>(EVENTS_SLUG, booking.event)
      : null
  const location = await getDocument<{ name?: string; timezone?: string }>(
    LOCATIONS_SLUG,
    event ? event.location : booking.location,
  )
  const when = (iso: string, style: 'long' | 'medium') =>
    formatDateTime(
      iso,
      getFormattingLocale(locale, getSiteCountry(payload)),
      getLocationTimezone(payload, location),
      {
        dateStyle: style,
        ...(style === 'medium' ? { timeStyle: 'short' } : {}),
      },
    )
  if (event) {
    const sessions = (booking.sessions ?? []).map((session) =>
      formatSessionTime(
        session,
        getFormattingLocale(locale, getSiteCountry(payload)),
        getLocationTimezone(payload, location),
        { dateStyle: 'medium', timeStyle: 'short' },
      ),
    )
    return {
      facts: [
        { label: strings.labels.event, value: event.title },
        ...(location?.name
          ? [{ label: strings.labels.where, value: location.name }]
          : []),
        {
          label:
            sessions.length > 1 ? strings.labels.sessions : strings.labels.when,
          value: sessions,
        },
      ],
      title: event.title,
    }
  }
  return {
    facts: [
      ...(location?.name
        ? [{ label: strings.stays.labels.location, value: location.name }]
        : []),
      ...(booking.startTime
        ? [
            {
              label: strings.stays.labels.checkIn,
              value: when(booking.startTime, 'long'),
            },
            {
              label: strings.stays.labels.checkOut,
              value: when(booking.endTime ?? booking.startTime, 'long'),
            },
          ]
        : []),
    ],
    title: location?.name ?? '',
  }
}

const LinkedGuest = ({
  body,
  context,
  facts,
  heading,
  manage,
  preview,
}: {
  body: string[]
  context: EmailContext
  facts: Fact[]
  heading: string
  manage: { after: string; before: string; href: string; label: string }
  preview: string
}) => {
  const { Facts, Heading, Layout, Link, Paragraph } = createEmailKit(context)
  return (
    <Layout preview={preview}>
      <Heading>{heading}</Heading>
      {body.map((paragraph) => (
        <Paragraph key={paragraph}>{paragraph}</Paragraph>
      ))}
      <Facts items={facts} />
      <Paragraph style={{ margin: 0 }}>
        {manage.before}
        <Link href={manage.href}>{manage.label}</Link>
        {manage.after}
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Tells a person that their account was linked to a party member of someone's
 * booking: who made it, what and when, that people related to them can register
 * them, and where they see it. Written in their language; a closed,
 * memorialized or restricted account is sent nothing.
 */
export const sendLinkedGuestEmail = async ({
  account,
  booker,
  booking,
  collection,
  payload,
  req,
}: {
  account: number | string
  booker: string
  booking: Booking
  collection: Collection
  payload: Payload
  /**
   * The request of the write the email reports; the email waits for its
   * commit.
   */
  req?: PayloadRequest
}): Promise<void> => {
  const person = (await payload
    .findByID({
      collection: getReservationOptions(payload).slugMap.users,
      depth: 0,
      id: account,
      overrideAccess: true,
      req,
    })
    .catch(() => null)) as Account | null
  if (!person?.email || person.memorializedAt || person.minorRestrictedAt) {
    return
  }
  const locale = isSiteLocale(payload, person.preferredLocale)
    ? person.preferredLocale
    : getDefaultLocale(payload)
  const context = await buildSiteEmailContext(payload, locale)
  const copy = getReservationEmailMessages(locale, context.messages)
    .linkedGuest[collection === REGISTRATIONS_SLUG ? 'registration' : 'stay']
  const { facts, title } = await getBookingFacts({
    booking,
    collection,
    locale,
    payload,
    req,
  })
  const values = {
    booker,
    event: title,
    location: title,
    name: getAccountName(person) || person.email,
  }
  const text = (template: string, extra: Record<string, string> = {}) =>
    formatMessage(locale, template, { ...values, ...extra })
  const [before = '', after = ''] = text(copy.manage, {
    link: '\u0000',
  }).split('\u0000')
  const { html, text: plain } = await renderEmail(
    <LinkedGuest
      body={copy.body.map((paragraph) => text(paragraph))}
      context={context}
      facts={facts}
      heading={text(copy.heading)}
      manage={{
        after,
        before,
        href: `${context.site.url}/${locale}${collection === REGISTRATIONS_SLUG ? REGISTRATIONS_PATH : RESERVATIONS_PATH}`,
        label: copy.manageLink,
      }}
      preview={text(copy.preview)}
    />,
  )
  await deliverEmail(
    payload,
    { html, subject: text(copy.subject), text: plain, to: person.email },
    { req },
  )
}

const NotRight = ({
  actionUrl,
  context,
  copy,
  facts,
  values,
}: {
  actionUrl: string
  context: EmailContext
  copy: ReturnType<typeof getReservationEmailMessages>['notRight']
  facts: Fact[]
  values: Record<string, string>
}) => {
  const { ActionButton, Facts, Heading, Layout, Paragraph } =
    createEmailKit(context)
  const locale = context.site.locale
  return (
    <Layout preview={formatMessage(locale, copy.body, values)}>
      <Heading>{copy.heading}</Heading>
      <Paragraph>{formatMessage(locale, copy.body, values)}</Paragraph>
      <Facts items={facts} />
      <ActionButton href={actionUrl}>{copy.open}</ActionButton>
      <Paragraph muted style={{ margin: 0 }}>
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Tells staff that a linked guest says a booking is not right, in the app's
 * default language, with a link to the booking in the admin panel. The booking
 * does not change. A failure to reach one recipient is logged and the others
 * are still sent.
 */
export const sendNotRightEmails = async ({
  booker,
  booking,
  collection,
  guest,
  payload,
  recipients,
  req,
}: {
  booker: string
  booking: Booking
  collection: Collection
  guest: string
  payload: Payload
  recipients: readonly string[]
  req?: PayloadRequest
}): Promise<void> => {
  if (recipients.length === 0) {
    payload.logger.warn({
      bookingId: String(booking.id),
      msg: 'reservation: nobody to tell that a linked guest reported a booking',
    })
    return
  }
  const locale = getDefaultLocale(payload)
  const context = await buildSiteEmailContext(payload, locale)
  const copy = getReservationEmailMessages(locale, context.messages).notRight
  const { facts, title } = await getBookingFacts({
    booking,
    collection,
    locale,
    payload,
    req,
  })
  const values = { booker, guest }
  const { html, text } = await renderEmail(
    <NotRight
      actionUrl={formatAdminURL({
        adminRoute: payload.config.routes.admin,
        includeBasePath: true,
        path: `/collections/${collection}/${booking.id}`,
        serverURL: payload.config.serverURL,
      })}
      context={context}
      copy={copy}
      facts={[
        { label: copy.guest, value: guest },
        { label: copy.booker, value: booker },
        ...(title ? [{ label: copy.booking, value: title }] : []),
        ...facts.filter((fact) => fact.value !== title),
      ]}
      values={values}
    />,
  )
  const subject = formatMessage(locale, copy.subject, values)
  for (const to of recipients) {
    try {
      await deliverEmail(payload, { html, subject, text, to }, { req })
    } catch (error) {
      payload.logger.error({
        bookingId: String(booking.id),
        err: error,
        msg: 'reservation: failed to tell staff a linked guest reported a booking',
        recipient: to,
      })
    }
  }
}
