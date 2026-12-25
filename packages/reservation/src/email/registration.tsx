import QRCode from 'qrcode'

import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest } from 'payload'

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
import { getPaymentInstructions } from '@pravahaone/payload-payment'
import {
  formatAmount,
  filterPaymentInstructions,
} from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  formatDateTimeRange,
  getFormattingLocale,
  getId,
  getSiteCountry,
} from '@pravahaone/shared'

import { getEventVenue } from '../lib/get-event-venue'
import { buildIcsCalendar } from '../lib/ics'
import {
  REGISTRATIONS_PATH,
  buildEventPath,
  buildScanPath,
  buildTicketLinkPath,
  buildWalletBadgePath,
  WALLETS,
} from '../lib/routes'
import { formatSessionTime } from '../lib/session-days'
import { getCurrency, type RegistrationLinks } from '../options'
import { getBooker, type Booker } from '../server/booker'
import { buildSessionEntry } from '../server/events'
import { getGuestLocale } from '../server/get-guest-locale'
import {
  computeTicketCode,
  computeTicketCancelKey,
  computeTicketLinkKey,
} from '../server/ticket-code'
import { getLocationTimezone } from '../server/time-zone'
import { getWaiverFallback, getWaiverText } from '../server/waiver'
import { getWalletBadge } from '../server/wallet/badges'
import { buildWalletLinks } from '../server/wallet/links'
import { EVENTS_SLUG, WAIVER_SNAPSHOTS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'
import {
  getReservationEmailMessages,
  formatPaymentTiming,
  type ReservationEmailMessages,
} from './messages'

/** The kinds of email a registration's guest is sent. */
export type RegistrationEmailKind = keyof ReservationEmailMessages['messages']

/** The kinds that tell a registration paid on arrival what it owes and how. */
const WITH_HOW_TO_PAY: readonly RegistrationEmailKind[] = [
  'pending',
  'confirmed',
  'promoted',
  'reminder',
  'paymentDue',
]

/**
 * The kinds that report a cancelled registration, which carry no calendar file.
 */
const CANCELLED: readonly RegistrationEmailKind[] = [
  'cancelled',
  'eventCancelled',
]

/** The kinds whose email carries the ticket. */
const WITH_TICKET: readonly RegistrationEmailKind[] = [
  'confirmed',
  'promoted',
  'reminder',
]

export type { RegistrationLinks } from '../options'

type Ticket = {
  code: string
  checkInCode: null | string
  qrUrl: string
  url: string
  /** Each wallet the app offers: its badge, which links to the pass. */
  wallets: {
    alt: string
    height: number
    href: string
    src: string
    width: number
  }[]
}

/** The height of a wallet's badge in an email, in CSS pixels. */
const BADGE_HEIGHT = 40

type Copy = ReservationEmailMessages['messages'][RegistrationEmailKind]

/** What is owed, and the organization's instructions for paying it. */
type HowToPay = { owing: string; rows: { label: string; text: string }[] }

/**
 * Returns a link as an email needs it: absolute, and a relative path prefixed
 * with the reader's locale unless it has one, since every page path is
 * locale-prefixed and an email has no current locale to fall back on.
 */
const absolute = (
  origin: string,
  href: string,
  locale: string,
  locales: readonly string[],
): string => {
  if (/^https?:\/\//.test(href)) return href
  const first = href.split('/')[1] ?? ''
  const path = locales.includes(first) ? href : `/${locale}${href}`
  return `${origin}${path}`
}

/**
 * The template for every registration email. It shows the heading and text for
 * the kind, the particulars, how to pay what is owed outside the processor, the
 * ticket when the kind carries one (its QR, its code and the check-in desk
 * code), the accepted waiver, the event's and the app's links, and the way back
 * to the booking for a member, a hosted guest or a visitor. Its text comes from
 * the locale files under the kind's name.
 */
const RegistrationEmail = ({
  context,
  copy,
  booker,
  facts,
  links,
  locales,
  pay,
  strings,
  ticket,
  timing,
  values,
  visitorUrl,
  waiver,
}: {
  context: EmailContext
  /** Whose booking it is, which says how it is managed (`getBooker`). */
  booker: Booker
  copy: Copy
  facts: Fact[]
  links: { donate?: string; event: { label: string; url: string }[] }
  locales: readonly string[]
  pay: HowToPay | null
  strings: ReservationEmailMessages['labels']
  ticket: null | Ticket
  /** When the money paid with moves, once the payment method is known. */
  timing: null | string
  values: Record<string, string>
  /** A visitor's way back to their registration: its ticket's link. */
  visitorUrl: string
  waiver: null | { title: string; url: string }
}) => {
  const { Badges, Facts, Heading, Image, Layout, Link, Paragraph } =
    createEmailKit(context)
  const locale = context.site.locale
  const text = (template: string, extra: Record<string, string> = {}) =>
    formatMessage(locale, template, { ...values, ...extra })
  const registrationsUrl = `${context.site.url}/${locale}${REGISTRATIONS_PATH}`
  const sentence = (
    template: string,
    link: { href: string; label: string },
    extra: Record<string, string> = {},
  ) => {
    // The link's label stands in for `{link}` so the sentence reads whole
    // in the text part and the anchor carries only the label in the HTML.
    const [before, after] = text(template, { ...extra, link: '\u0000' }).split(
      '\u0000',
    )
    return (
      <>
        {before}
        <Link href={link.href}>{link.label}</Link>
        {after}
      </>
    )
  }
  return (
    <Layout preview={text(copy.preview)}>
      <Heading>{text(copy.heading)}</Heading>
      {copy.body.map((paragraph) => (
        <Paragraph key={paragraph}>{text(paragraph)}</Paragraph>
      ))}
      <Facts items={facts} />
      {pay ? (
        <Paragraph>
          <strong>{text(strings.howToPay, { amount: pay.owing })}</strong>
          {pay.rows.map((row) => (
            <span key={row.label}>
              <br />
              <strong>{row.label}:</strong> {row.text}
            </span>
          ))}
        </Paragraph>
      ) : null}
      {timing ? <Paragraph>{timing}</Paragraph> : null}
      {ticket ? (
        <>
          <Image
            alt={`${strings.ticket}: ${ticket.code}`}
            height={240}
            src={ticket.qrUrl}
            width={240}
          />
          <Facts
            items={[
              { label: strings.ticket, value: ticket.code },
              ...(ticket.checkInCode
                ? [{ label: strings.checkInCode, value: ticket.checkInCode }]
                : []),
            ]}
          />
          <Paragraph>{strings.showTicket}</Paragraph>
          <Paragraph>
            <Link href={ticket.url}>{strings.ticketLink}</Link>
          </Paragraph>
          {ticket.wallets.length > 0 ? (
            <>
              <Badges items={ticket.wallets} />
              <Paragraph muted>{strings.walletElsewhere}</Paragraph>
            </>
          ) : null}
        </>
      ) : null}
      {waiver ? (
        <Paragraph>
          {sentence(
            strings.waiver,
            { href: waiver.url, label: strings.waiverLink },
            { title: waiver.title },
          )}
        </Paragraph>
      ) : null}
      {links.event.length > 0 ? (
        <Paragraph>
          <strong>{strings.links}</strong>
          {links.event.map((link) => (
            <span key={link.url}>
              <br />
              <Link
                href={absolute(context.site.url, link.url, locale, locales)}
              >
                {link.label}
              </Link>
            </span>
          ))}
        </Paragraph>
      ) : null}
      {copy.after.map((paragraph) => (
        <Paragraph key={paragraph}>{text(paragraph)}</Paragraph>
      ))}
      {links.donate ? (
        <Paragraph>
          {sentence(strings.donate, {
            href: absolute(context.site.url, links.donate, locale, locales),
            label: strings.donateLink,
          })}
        </Paragraph>
      ) : null}
      <Paragraph style={{ margin: 0 }}>
        {booker === 'hosted'
          ? strings.hosted
          : booker === 'visitor'
            ? sentence(strings.visitor, {
                href: visitorUrl,
                label: strings.visitorLink,
              })
            : sentence(strings.manage, {
                href: registrationsUrl,
                label: strings.manageLink,
              })}
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Returns the address a registration's emails go to: the member's, else the
 * guest's; `null` where neither has one. Read at depth 1, so the member is
 * there.
 */
export const getRegistrationRecipient = (
  registration: Registration,
): null | string =>
  (typeof registration.customer === 'object' && registration.customer
    ? registration.customer.email
    : null) ??
  registration.guest?.email ??
  null

/**
 * Sends one registration email to its guest: the member, or the hosted guest in
 * the language on the booking. It reads the event and the frozen waiver's title
 * in the guest's language and attaches a calendar file of the sessions
 * attended. When the kind carries the ticket, the QR code is both an inline
 * image and an attachment, for an email client that blocks images. Nothing is
 * sent to a registration with no address.
 */
export const sendRegistrationEmail = async ({
  kind,
  links = {},
  payload,
  previous = [],
  req,
  registration,
}: {
  kind: RegistrationEmailKind
  links?: RegistrationLinks
  payload: Payload
  /** The sessions as they stood before a move, named beside the new times. */
  previous?: NonNullable<Registration['sessions']>
  /**
   * The request of the write the email reports: reads run in its transaction,
   * and the email waits for the commit.
   */
  req?: PayloadRequest
  registration: Registration
}): Promise<void> => {
  const member =
    typeof registration.customer === 'object' && registration.customer
      ? registration.customer
      : null
  const booker = getBooker(registration)
  const to = getRegistrationRecipient(registration)
  if (!to) return
  const locale = getGuestLocale(payload, registration)
  const context = await buildSiteEmailContext(payload, locale)
  const strings = getReservationEmailMessages(locale, context.messages)
  const labels = strings.labels
  // A visitor has no account pages, so where a kind's text sends a member to
  // them, the visitor's own text is used.
  const kindCopy: Copy = strings.messages[kind]
  const copy: Copy =
    booker === 'visitor' && 'visitor' in kindCopy
      ? ({ ...kindCopy, ...kindCopy.visitor } as Copy)
      : kindCopy

  const event = (await payload.findByID({
    collection: EVENTS_SLUG,
    id: getId(registration.event),
    depth: 1,
    locale: locale as never,
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as Event
  // Where it is held, and the location that organizes it when that differs.
  const { heldAt: locationName, organizer } = getEventVenue(event)
  const timezone = getLocationTimezone(payload, event.location)
  const language = getFormattingLocale(locale, getSiteCountry(payload))
  const guestName = member
    ? member.name || member.email
    : [registration.guest?.honorific, registration.guest?.name]
        .filter(Boolean)
        .join(' ')

  // In time order, as a guest may add an earlier session later.
  const sessions = [...(registration.sessions ?? [])].sort((a, b) =>
    a.startTime.localeCompare(b.startTime),
  )
  // A session held somewhere other than the event's location says where.
  const getSessionPlace = (id: string) =>
    event.sessions?.find((each) => each.id === id)?.place
  const sessionLabel = (session: (typeof sessions)[number]) => {
    const start = formatSessionTime(session, language, timezone)
    // The days of an all-day session say its end too.
    const end = session.firstDay
      ? ''
      : ` – ${formatDateTime(session.endTime, language, timezone)}`
    const time = session.label
      ? `${session.label} (${start})`
      : `${start}${end}`
    const place = getSessionPlace(session.session)
    return place ? `${time} · ${place}` : time
  }
  const sessionLabels = sessions.map(sessionLabel)
  // A party member with no name (the event asks for numbers only) is named
  // by position: "Ana +1".
  const partyNames = [
    guestName,
    ...(registration.party ?? []).map(
      (row, index) => row.name || `${guestName} +${index + 1}`,
    ),
  ]
  const paymentStatus = registration.payment?.status ?? 'none'
  const paymentLabel =
    labels[`payment_${paymentStatus}` as keyof typeof labels] ?? paymentStatus
  const amount =
    registration.payment?.amountAgreed && registration.payment.amountAgreed > 0
      ? formatAmount(
          registration.payment.amountAgreed,
          getCurrency(registration.payment, payload),
          getFormattingLocale(locale, getSiteCountry(payload)),
        )
      : null

  const facts: Fact[] = [
    { label: labels.event, value: event.title },
    ...(locationName ? [{ label: labels.where, value: locationName }] : []),
    ...(organizer ? [{ label: labels.organizer, value: organizer.name }] : []),
    {
      label: sessionLabels.length > 1 ? labels.sessions : labels.when,
      value: sessionLabels,
    },
    ...(previous.length > 0
      ? [{ label: labels.before, value: previous.map(sessionLabel) }]
      : []),
    { label: labels.party, value: partyNames },
    ...(amount
      ? [
          {
            label: labels.payment,
            value: `${amount} · ${String(paymentLabel)}`,
          },
        ]
      : []),
    // A cancelled registration names its stay only when it had one.
    ...(registration.lodging?.requested &&
    (!CANCELLED.includes(kind) || registration.reservation)
      ? [
          {
            label: labels.stay,
            value: CANCELLED.includes(kind)
              ? labels.stayCancelled
              : // A moved session's email names the nights the bed now holds.
                kind === 'moved' &&
                  registration.reservation &&
                  registration.lodging?.checkIn &&
                  registration.lodging.checkOut
                ? formatDateTimeRange(
                    registration.lodging.checkIn,
                    registration.lodging.checkOut,
                    getFormattingLocale(locale, getSiteCountry(payload)),
                    timezone,
                    { dateStyle: 'medium' },
                  )
                : registration.reservation || kind !== 'confirmed'
                  ? labels.stayPending
                  : labels.stayNone,
          },
        ]
      : []),
  ]

  const owing =
    (registration.payment?.amountAgreed ?? 0) -
    (registration.payment?.amountPaid ?? 0)
  let pay: HowToPay | null = null
  if (
    WITH_HOW_TO_PAY.includes(kind) &&
    paymentStatus === 'due' &&
    registration.payment?.settlement === 'on-arrival' &&
    owing > 0
  ) {
    const rows = filterPaymentInstructions(
      await getPaymentInstructions(payload, locale, req, 'bookings'),
      registration.payment.declaredMethod,
    )
    pay = {
      owing: formatAmount(
        owing,
        getCurrency(registration.payment, payload),
        getFormattingLocale(locale, getSiteCountry(payload)),
      ),
      rows: rows.map((row) => ({
        label:
          row.method === 'other'
            ? row.label
            : String(
                labels[`method_${row.method}` as keyof typeof labels] ??
                  row.label,
              ),
        text: row.instructions,
      })),
    }
  }

  const code = computeTicketCode(payload.secret, registration.id)
  // The ticket's link carries its key, so a guest with no account, or a
  // member not signed in, opens it from the email. A visitor's link also
  // carries the cancel key; a member cancels from the account.
  const url = `${payload.config.serverURL}${buildTicketLinkPath(
    locale,
    code,
    computeTicketLinkKey(payload.secret, code),
    booker === 'visitor'
      ? computeTicketCancelKey(payload.secret, code)
      : undefined,
  )}`
  const offered = buildWalletLinks(payload, code)
  const ticket: null | Ticket = WITH_TICKET.includes(kind)
    ? {
        code,
        checkInCode: registration.checkInCode ?? null,
        qrUrl: `${payload.config.serverURL}/api/registrations/ticket/${code}/qr`,
        url,
        wallets: WALLETS.flatMap((which) => {
          const href = offered[which]
          if (!href) return []
          const badge = getWalletBadge(which, locale)
          return [
            {
              alt:
                which === 'apple'
                  ? labels.addToAppleWallet
                  : labels.addToGoogleWallet,
              height: BADGE_HEIGHT,
              href: `${payload.config.serverURL}${href}`,
              src: `${payload.config.serverURL}${buildWalletBadgePath(which, locale, 'png')}`,
              width: Math.round((BADGE_HEIGHT * badge.width) / badge.height),
            },
          ]
        }),
      }
    : null

  let waiver: null | { title: string; url: string } = null
  const snapshotId = getId(registration.waiver?.snapshot)
  if (snapshotId) {
    const snapshot = await payload
      .findByID({
        collection: WAIVER_SNAPSHOTS_SLUG,
        id: snapshotId,
        depth: 0,
        overrideAccess: true,
        req,
      })
      .catch(() => null)
    const wording = getWaiverText(
      snapshot?.content,
      locale,
      getWaiverFallback(payload, locale),
    )
    if (wording) waiver = { title: wording.title, url: `${url}#waiver` }
  }

  const values = {
    amount:
      pay?.owing ??
      formatAmount(
        Math.max(owing, 0),
        getCurrency(registration.payment, payload),
        getFormattingLocale(locale, getSiteCountry(payload)),
      ),
    event: event.title,
    name: guestName,
    site: context.site.name,
  }
  const { html, text } = await renderEmail(
    <RegistrationEmail
      context={context}
      copy={copy}
      facts={facts}
      booker={booker}
      links={{
        donate: links.donate,
        event: (event.links ?? []).map((link) => ({
          label: link.label,
          url: link.url,
        })),
      }}
      locales={
        payload.config.localization
          ? payload.config.localization.localeCodes
          : [locale]
      }
      pay={pay}
      timing={formatPaymentTiming(registration.payment, labels)}
      strings={labels}
      ticket={ticket}
      values={values}
      visitorUrl={url}
      waiver={waiver}
    />,
  )

  const attachments: {
    content: string
    contentType: string
    filename: string
  }[] = []
  if (ticket) {
    // The same QR code as an attachment, in base64 as the email adapter takes
    // it, encoding the scan URL with no locale, as the endpoint's image does.
    const png = await QRCode.toBuffer(
      `${payload.config.serverURL}${buildScanPath(code)}`,
      {
        errorCorrectionLevel: 'M',
        margin: 2,
        type: 'png',
        width: 480,
      },
    )
    attachments.push({
      content: png.toString('base64'),
      contentType: 'image/png',
      filename: 'ticket.png',
    })
  }
  if (!CANCELLED.includes(kind) && sessions.length > 0) {
    const page = {
      locale,
      url: `${payload.config.serverURL}${buildEventPath(locale, event.slug)}`,
    }
    attachments.push({
      content: buildIcsCalendar({
        // The times are the registration's own, as in the email's text.
        entries: sessions.map(
          ({ endTime, firstDay, label, lastDay, session: id, startTime }) => ({
            ...buildSessionEntry(
              payload,
              event,
              {
                label,
                ...event.sessions?.find((each) => each.id === id),
                endTime,
                firstDay,
                id,
                lastDay,
                startTime,
              },
              page,
            ),
            // The guest attends, so the time is taken.
            transparent: false,
          }),
        ),
      }),
      contentType: 'text/calendar',
      filename: 'event.ics',
    })
  }
  await deliverEmail(
    payload,
    {
      attachments,
      html,
      subject: formatMessage(locale, copy.subject, values),
      text,
      to,
    },
    { req },
  )
}
