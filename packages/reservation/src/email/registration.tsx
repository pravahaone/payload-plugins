import QRCode from 'qrcode'

import { isolateObjectProperty } from 'payload'
import type { Payload, PayloadRequest } from 'payload'

import {
  emailKit,
  formatMessage,
  renderEmail,
  type EmailContext,
  type Fact,
} from '@pravahaone/payload-messaging/email'
import {
  deliverEmail,
  siteEmailContext,
} from '@pravahaone/payload-messaging/server'
import { paymentInstructionsFor } from '@pravahaone/payload-payment'
import {
  formatAmount,
  instructionsToShow,
} from '@pravahaone/payload-payment/lib'
import {
  formatDateTime,
  formatDateTimeRange,
  formattingLocale,
  idOf,
  siteCountryOf,
} from '@pravahaone/shared'

import { eventPlace } from '../lib/event-place'
import { icsEvent } from '../lib/ics'
import {
  REGISTRATIONS_PATH,
  scanPath,
  ticketLinkPath,
  walletBadgePath,
  WALLETS,
} from '../lib/routes'
import { currencyOf, type RegistrationLinks } from '../options'
import { bookerOf, type Booker } from '../server/booker'
import { guestLocale } from '../server/guest-locale'
import {
  computeTicketCode,
  ticketCancelKey,
  ticketLinkKey,
} from '../server/ticket-code'
import { placeZone } from '../server/time-zone'
import { waiverFallbackOf, waiverTextFor } from '../server/waiver'
import { walletBadge } from '../server/wallet/badges'
import { walletLinks } from '../server/wallet/links'
import { EVENTS_SLUG, WAIVER_SNAPSHOTS_SLUG } from '../slugs'
import type { Event, Registration } from '../types'
import {
  reservationEmailMessages,
  timingOf,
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
 * A link as a message needs it: absolute, and a site path prefixed with
 * the reader's locale unless it names one already, since every site path
 * is locale-prefixed and mail has no current locale to fall back on.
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
 * One template for every registration message: the
 * heading and the paragraphs for the moment, the particulars, the ticket
 * what is owing and how to pay it when the booking is settled outside
 * the processor, the ticket when the moment carries
 * one (its QR, its code and the desk code, with how to use them), the waiver the guest accepted, the event's own links,
 * the site's donate link, and the way to the account page for a
 * member, the notice that staff hold the booking for a hosted guest, or
 * the ticket's link for a visitor, who has no account page. Copy lives in
 * the locale files under the kind's name, a visitor's own beside it.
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
  /** Whose booking it is, which says how it is managed (`bookerOf`). */
  booker: Booker
  copy: Copy
  facts: Fact[]
  links: { donate?: string; event: { label: string; url: string }[] }
  locales: readonly string[]
  pay: HowToPay | null
  strings: ReservationEmailMessages['labels']
  ticket: null | Ticket
  /** When the money paid with moves, once the way it was paid is known. */
  timing: null | string
  values: Record<string, string>
  /** A visitor's way back to their registration: its ticket's link. */
  visitorUrl: string
  waiver: null | { title: string; url: string }
}) => {
  const { Badges, Facts, Heading, Image, Layout, Link, Paragraph } =
    emailKit(context)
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
  const booker = bookerOf(registration)
  const to = member?.email ?? registration.guest?.email
  if (!to) return
  const locale = guestLocale(payload, registration)
  const context = await siteEmailContext(payload, locale)
  const strings = reservationEmailMessages(locale, context.messages)
  const labels = strings.labels
  // A visitor has no account pages, so where a moment's words send a
  // member to them, the visitor's own are read.
  const kindCopy: Copy = strings.messages[kind]
  const copy: Copy =
    booker === 'visitor' && 'visitor' in kindCopy
      ? ({ ...kindCopy, ...kindCopy.visitor } as Copy)
      : kindCopy

  const event = (await payload.findByID({
    collection: EVENTS_SLUG,
    id: idOf(registration.event),
    depth: 1,
    locale: locale as never,
    overrideAccess: true,
    req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
  })) as Event
  // Where it is held, and the location that organizes it where that is
  // elsewhere.
  const { heldAt: locationName, organizer } = eventPlace(event)
  const timeZone = placeZone(payload, event.location)
  const when = (iso: string) =>
    formatDateTime(
      iso,
      formattingLocale(locale, siteCountryOf(payload)),
      timeZone,
    )
  const guestName = member
    ? member.name || member.email
    : [registration.guest?.honorific, registration.guest?.name]
        .filter(Boolean)
        .join(' ')

  const sessions = registration.sessions ?? []
  // A session held somewhere other than the event's location says where.
  const placeOf = (id: string) =>
    event.sessions?.find((each) => each.id === id)?.place
  const sessionLabel = (session: (typeof sessions)[number]) => {
    const time = session.label
      ? `${session.label} (${when(session.startTime)})`
      : `${when(session.startTime)} – ${when(session.endTime)}`
    const place = placeOf(session.session)
    return place ? `${time} · ${place}` : time
  }
  const sessionLabels = sessions.map(sessionLabel)
  // A row with no name, where the event asks numbers only, is its place.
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
          currencyOf(registration.payment, payload),
          formattingLocale(locale, siteCountryOf(payload)),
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
                    formattingLocale(locale, siteCountryOf(payload)),
                    timeZone,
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
    const rows = instructionsToShow(
      await paymentInstructionsFor(payload, locale, req, 'bookings'),
      registration.payment.declaredMethod,
    )
    pay = {
      owing: formatAmount(
        owing,
        currencyOf(registration.payment, payload),
        formattingLocale(locale, siteCountryOf(payload)),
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
  const url = `${payload.config.serverURL}${ticketLinkPath(
    locale,
    code,
    ticketLinkKey(payload.secret, code),
    booker === 'visitor' ? ticketCancelKey(payload.secret, code) : undefined,
  )}`
  const offered = walletLinks(payload, code)
  const ticket: null | Ticket = WITH_TICKET.includes(kind)
    ? {
        code,
        checkInCode: registration.checkInCode ?? null,
        qrUrl: `${payload.config.serverURL}/api/registrations/ticket/${code}/qr`,
        url,
        wallets: WALLETS.flatMap((which) => {
          const href = offered[which]
          if (!href) return []
          const badge = walletBadge(which, locale)
          return [
            {
              alt:
                which === 'apple'
                  ? labels.addToAppleWallet
                  : labels.addToGoogleWallet,
              height: BADGE_HEIGHT,
              href: `${payload.config.serverURL}${href}`,
              src: `${payload.config.serverURL}${walletBadgePath(which, locale, 'png')}`,
              width: Math.round((BADGE_HEIGHT * badge.width) / badge.height),
            },
          ]
        }),
      }
    : null

  let waiver: null | { title: string; url: string } = null
  const snapshotId = idOf(registration.waiver?.snapshot)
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
    const wording = waiverTextFor(
      snapshot?.content,
      locale,
      waiverFallbackOf(payload, locale),
    )
    if (wording) waiver = { title: wording.title, url: `${url}#waiver` }
  }

  const values = {
    amount:
      pay?.owing ??
      formatAmount(
        Math.max(owing, 0),
        currencyOf(registration.payment, payload),
        formattingLocale(locale, siteCountryOf(payload)),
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
      timing={timingOf(registration.payment, labels)}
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
      `${payload.config.serverURL}${scanPath(code)}`,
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
    attachments.push({
      content: icsEvent({
        end: sessions[sessions.length - 1]!.endTime,
        location: locationName,
        start: sessions[0]!.startTime,
        summary: event.title,
        timeZone,
        uid: `registration-${registration.id}@${context.site.name.replace(/\s+/g, '-').toLowerCase()}`,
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
