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
  getFormattingLocale,
  getId,
  getSiteCountry,
} from '@pravahaone/shared'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { buildIcsEvent } from '../lib/ics'
import { RESERVATIONS_PATH, buildVisitorStayPath } from '../lib/routes'
import { getCurrency, getReservationOptions } from '../options'
import { getBooker, type Booker } from '../server/booker'
import { computeStayLinkKey } from '../server/stay-link'
import { getLocationTimezone } from '../server/time-zone'
import { LOCATIONS_SLUG, STAY_ROOMS_SLUG } from '../slugs'
import type { Reservation, StayRoom } from '../types'
import {
  getReservationEmailMessages,
  formatPaymentTiming,
  type ReservationEmailMessages,
} from './messages'

/** The kinds of email a stay's guest is sent. */
export type StayEmailKind = keyof ReservationEmailMessages['stays']['messages']

type Copy = ReservationEmailMessages['stays']['messages'][StayEmailKind]

/** What is owed, and the organization's instructions for paying it. */
type HowToPay = { owing: string; rows: { label: string; text: string }[] }

/**
 * The template for every email to a stay's guest (`StayEmailKind`). Each shows
 * the particulars and, after the request, how to pay what a stay paid outside
 * the processor still owes. A member is pointed to their reservations, a hosted
 * guest to the staff who arranged the stay, and a visitor to reply or to open
 * the stay by its link. Its text comes from the locale files under `stays`.
 */
const Stay = ({
  booker,
  context,
  copy,
  facts,
  houseTerms,
  pay,
  shared,
  strings,
  timing,
  values,
  visitorUrl,
}: {
  /** Whose stay it is, which says how it is managed (`getBooker`). */
  booker: Booker
  context: EmailContext
  copy: Copy
  facts: Fact[]
  houseTerms: boolean
  pay: HowToPay | null
  shared: ReservationEmailMessages['labels']
  strings: ReservationEmailMessages['stays']['labels']
  /** When the money paid with moves, once the payment method is known. */
  timing: null | string
  values: Record<string, string>
  /** A visitor's stay's page, its key in the query; none for anyone else. */
  visitorUrl: null | string
}) => {
  const { Facts, Heading, Layout, Link, Paragraph } = createEmailKit(context)
  const locale = context.site.locale
  const text = (template: string, extra: Record<string, string> = {}) =>
    formatMessage(locale, template, { ...values, ...extra })
  // The link's label stands in for `{link}` so the sentence reads whole in
  // the text part and the anchor carries only the label in the HTML.
  const sentence = (template: string, href: string, label: string) => {
    const [before, after] = text(template, { link: '\u0000' }).split('\u0000')
    return (
      <>
        {before}
        <Link href={href}>{label}</Link>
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
          <strong>{text(shared.howToPay, { amount: pay.owing })}</strong>
          {pay.rows.map((row) => (
            <span key={row.label}>
              <br />
              <strong>{row.label}:</strong> {row.text}
            </span>
          ))}
        </Paragraph>
      ) : null}
      {timing ? <Paragraph>{timing}</Paragraph> : null}
      {booker === 'hosted' && houseTerms ? (
        <Paragraph>{strings.houseTerms}</Paragraph>
      ) : null}
      {copy.after.map((paragraph) => (
        <Paragraph key={paragraph}>{text(paragraph)}</Paragraph>
      ))}
      <Paragraph style={{ margin: 0 }}>
        {booker === 'hosted'
          ? strings.hosted
          : booker === 'visitor' && visitorUrl
            ? sentence(strings.visitor, visitorUrl, strings.visitorLink)
            : sentence(
                strings.manage,
                `${context.site.url}/${locale}${RESERVATIONS_PATH}`,
                strings.manageLink,
              )}
        <br />
        {context.site.name}
      </Paragraph>
    </Layout>
  )
}

/**
 * Returns whom a stay's guest is told to contact, as lines: the coordinator the
 * stay names, by their account's name, email and primary (else first) phone;
 * else the house's `guestContact`; else nobody.
 */
const getGuestContact = async ({
  location,
  payload,
  req,
  reservation,
}: {
  /**
   * The stay's location, read with `overrideAccess`, since only staff may
   * read its `guestContact`.
   */
  location: unknown
  payload: Payload
  req?: PayloadRequest
  reservation: Reservation
}): Promise<string[]> => {
  const coordinatorId = getId(reservation.coordinator)
  const coordinator = coordinatorId
    ? ((await payload
        .findByID({
          collection: getReservationOptions(payload).slugMap.users,
          depth: 0,
          id: coordinatorId,
          overrideAccess: true,
          req,
        })
        .catch(() => null)) as null | {
        email?: null | string
        name?: null | string
        phones?: null | { isPrimary?: boolean | null; number?: string }[]
      })
    : null
  if (coordinator) {
    const phone =
      (coordinator.phones ?? []).find((row) => row.isPrimary) ??
      coordinator.phones?.[0]
    return [coordinator.name, coordinator.email, phone?.number].filter(
      (line): line is string => Boolean(line),
    )
  }
  const house = ((location as null | { guestContact?: unknown })
    ?.guestContact ?? null) as null | {
    email?: null | string
    name?: null | string
    phone?: null | string
  }
  return [house?.name, house?.email, house?.phone].filter(
    (line): line is string => Boolean(line),
  )
}

/**
 * Returns the address a stay's emails go to: the member's, else that of the
 * hosted guest named on it; `null` where there is none. Read at depth 1, so
 * the member is there.
 */
export const getStayRecipient = (reservation: Reservation): null | string => {
  if (typeof reservation.customer === 'object' && reservation.customer) {
    return reservation.customer.email ?? null
  }
  const guest = reservation.guest
  return (guest?.name ? guest.email : null) ?? null
}

/**
 * Sends one email about a stay to its guest, in their language: the member, or
 * the hosted guest named on it (whose confirmation has its own text). Nothing
 * is sent to a stay with no address.
 */
export const sendStayEmail = async ({
  kind,
  payload,
  req,
  reservation,
}: {
  kind: StayEmailKind
  payload: Payload
  /**
   * The request of the write the email reports: reads run in its transaction,
   * and the email waits for the commit.
   */
  req?: PayloadRequest
  /** Read at depth 1, so the member is there. */
  reservation: Reservation
}): Promise<void> => {
  const member =
    typeof reservation.customer === 'object' && reservation.customer
      ? reservation.customer
      : null
  const guest = member ? null : reservation.guest
  const to = getStayRecipient(reservation)
  if (!to) return
  const guestName = member
    ? member.name || member.email
    : [guest?.honorific, guest?.name].filter(Boolean).join(' ')
  const wanted = member ? member.preferredLocale : guest?.locale
  const locale = isSiteLocale(payload, wanted)
    ? wanted
    : getDefaultLocale(payload)
  const context = await buildSiteEmailContext(payload, locale)
  const messages = getReservationEmailMessages(locale, context.messages)
  const strings = messages.stays.labels
  const shared = messages.labels
  const copy = messages.stays.messages[kind]

  const roomId = getId(reservation.resource)
  const room = roomId
    ? await payload
        .findByID({
          collection: STAY_ROOMS_SLUG,
          id: roomId,
          depth: 0,
          overrideAccess: true,
          req,
        })
        .catch(() => null)
    : null
  const locationId = getId((room as null | StayRoom)?.location)
  const location = locationId
    ? await payload
        .findByID({
          collection: LOCATIONS_SLUG,
          id: locationId,
          depth: 0,
          locale: locale as never,
          overrideAccess: true,
          req: req && isolateObjectProperty(req, ['fallbackLocale', 'locale']),
        })
        .catch(() => null)
    : null
  const locationName = location?.name ?? context.site.name
  // The nights as the location counts them.
  const dateLabel = (iso: string) =>
    formatDateTime(
      iso,
      getFormattingLocale(locale, getSiteCountry(payload)),
      getLocationTimezone(payload, location),
      {
        dateStyle: 'long',
      },
    )

  const payment = reservation.payment
  const currency = getCurrency(payment, payload)
  const status = payment?.status ?? 'none'
  const agreed = payment?.amountAgreed ?? 0
  const owing = agreed - (payment?.amountPaid ?? 0)
  // Nothing about money while a coordinator may still decline the stay.
  const received = kind === 'received'
  let pay: HowToPay | null = null
  if (
    !received &&
    status === 'due' &&
    payment?.settlement === 'on-arrival' &&
    owing > 0
  ) {
    const rows = filterPaymentInstructions(
      await getPaymentInstructions(payload, locale, req, 'bookings'),
      payment.declaredMethod,
    )
    pay = {
      owing: formatAmount(
        owing,
        currency,
        getFormattingLocale(locale, getSiteCountry(payload)),
      ),
      rows: rows.map((row) => ({
        // A method of kind "other" carries its own name; a named method uses
        // the plugin's email wording.
        label:
          row.method === 'other'
            ? row.label
            : String(
                shared[`method_${row.method}` as keyof typeof shared] ??
                  row.label,
              ),
        text: row.instructions,
      })),
    }
  }

  const guests = [
    guestName,
    ...(reservation.party ?? []).map((row) => row.name),
  ]
  // Whom the guest contacts, sent with the confirmation.
  const contact =
    kind === 'confirmed'
      ? await getGuestContact({ location, payload, req, reservation })
      : []
  const facts: Fact[] = [
    { label: strings.location, value: locationName },
    { label: strings.checkIn, value: dateLabel(reservation.startTime) },
    {
      label: strings.checkOut,
      value: dateLabel(reservation.endTime ?? reservation.startTime),
    },
    { label: strings.guests, value: guests },
    ...(contact.length > 0
      ? [{ label: strings.guestCoordinator, value: contact }]
      : []),
    ...(agreed > 0 && !received
      ? [
          {
            label: strings.payment,
            value: `${formatAmount(agreed, currency, getFormattingLocale(locale, getSiteCountry(payload)))} · ${String(
              shared[`payment_${status}` as keyof typeof shared] ?? status,
            )}`,
          },
        ]
      : []),
  ]

  const values = {
    amount:
      pay?.owing ??
      formatAmount(
        Math.max(owing, 0),
        currency,
        getFormattingLocale(locale, getSiteCountry(payload)),
      ),
    location: locationName,
    name: guestName,
    site: context.site.name,
  }
  const { html, text } = await renderEmail(
    <Stay
      context={context}
      copy={copy}
      facts={facts}
      booker={getBooker(reservation)}
      houseTerms={kind === 'confirmed'}
      pay={pay}
      shared={shared}
      strings={strings}
      timing={formatPaymentTiming(reservation.payment, shared)}
      values={values}
      visitorUrl={
        getBooker(reservation) === 'visitor'
          ? `${context.site.url}${buildVisitorStayPath(locale, reservation.id, computeStayLinkKey(payload.secret, reservation.id))}`
          : null
      }
    />,
  )
  // A confirmed stay carries its nights as a calendar file, and so does
  // one whose nights have changed.
  const attachments =
    kind === 'confirmed' || kind === 'changed'
      ? [
          {
            content: buildIcsEvent({
              end: reservation.endTime ?? reservation.startTime,
              location: locationName,
              start: reservation.startTime,
              summary: formatMessage(locale, strings.calendarSummary, values),
              timezone: getLocationTimezone(payload, location),
              uid: `stay-${reservation.id}@${context.site.name.replace(/\s+/g, '-').toLowerCase()}`,
            }),
            contentType: 'text/calendar',
            filename: 'stay.ics',
          },
        ]
      : []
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
