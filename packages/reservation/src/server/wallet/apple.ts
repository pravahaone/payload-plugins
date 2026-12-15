import { PKPass } from 'passkit-generator'

import { formatMessage } from '@pravahaone/payload-messaging/server'

import type { AppleWalletOptions } from '../../options'
import type { TicketPass } from './ticket-pass'
import type { PassImages } from './wallet-images'
import { APPLE_WWDR_G4 } from './wwdr'

/** The media type that Safari and Mail open in Wallet. */
export const PKPASS_TYPE = 'application/vnd.apple.pkpass'

/**
 * How long before each session a pass shows on the lock screen, as the guest is
 * on their way.
 */
const RELEVANT_BEFORE_MS = 2 * 60 * 60 * 1000

/** Returns `#rrggbb` as the `rgb(r, g, b)` a pass's colors are written in. */
const appleColor = (hex: string): string => {
  const value = hex.replace('#', '')
  const [r, g, b] = [0, 2, 4].map((at) =>
    Number.parseInt(value.slice(at, at + 2), 16),
  )
  return `rgb(${r}, ${g}, ${b})`
}

/**
 * Builds the pass's `pass.json`: the classic event ticket, since a poster event
 * ticket admits by NFC and never by a QR code. The front names the event, its
 * first session, the venue, the holder and their party; the back lists every
 * session, the codes and the ticket's link. The QR code is the ticket's, with
 * the check-in code beneath it to type. It shows on the lock screen for each
 * session and is grayed out after the last.
 */
export const buildApplePassJson = (
  pass: TicketPass,
  apple: Pick<AppleWalletOptions, 'passTypeIdentifier' | 'teamIdentifier'>,
): Record<string, unknown> => {
  const { labels, locale, sessions } = pass
  const first = sessions[0]
  const last = sessions.at(-1)
  const attending =
    pass.guests > 1
      ? `${pass.holder} · ${formatMessage(locale, labels.guests, { count: pass.guests })}`
      : pass.holder
  const sessionLine = (session: TicketPass['sessions'][number]) =>
    [session.label, session.text, session.place].filter(Boolean).join(' · ')
  return {
    backgroundColor: appleColor(pass.colors.background),
    barcodes: [
      {
        altText: pass.checkInCode ?? pass.code,
        format: 'PKBarcodeFormatQR',
        message: pass.scanUrl,
        messageEncoding: 'iso-8859-1',
      },
    ],
    description: pass.event.title,
    eventTicket: {
      auxiliaryFields: [
        { key: 'attending', label: labels.party, value: attending },
      ],
      backFields: [
        {
          key: 'sessions',
          label: sessions.length > 1 ? labels.sessions : labels.when,
          value: sessions.map(sessionLine).join('\n'),
        },
        ...(pass.checkInCode
          ? [
              {
                key: 'checkInCode',
                label: labels.checkInCode,
                value: pass.checkInCode,
              },
            ]
          : []),
        { key: 'code', label: labels.ticket, value: pass.code },
        // Wallet makes a link of a URL on the back.
        { key: 'ticket', label: labels.ticketLink, value: pass.ticketUrl },
      ],
      primaryFields: [
        { key: 'event', label: labels.event, value: pass.event.title },
      ],
      secondaryFields: [
        ...(first
          ? [
              {
                key: 'when',
                label: labels.when,
                value: first.label
                  ? `${first.label} · ${first.text}`
                  : first.text,
              },
            ]
          : []),
        ...(pass.venue
          ? [{ key: 'where', label: labels.where, value: pass.venue.name }]
          : []),
      ],
    },
    ...(last ? { expirationDate: last.end } : {}),
    foregroundColor: appleColor(pass.colors.foreground),
    formatVersion: 1,
    labelColor: appleColor(pass.colors.label),
    logoText: pass.organization,
    organizationName: pass.organization,
    passTypeIdentifier: apple.passTypeIdentifier,
    relevantDates: sessions.map((session) => ({
      endDate: session.end,
      startDate: new Date(
        Date.parse(session.start) - RELEVANT_BEFORE_MS,
      ).toISOString(),
    })),
    semantics: {
      attendeeName: pass.holder,
      eventName: pass.event.title,
      eventType: 'PKEventTypeGeneric',
      ...(first ? { eventStartDate: first.start } : {}),
      ...(last ? { eventEndDate: last.end } : {}),
      ...(pass.venue ? { venueName: pass.venue.name } : {}),
    },
    serialNumber: pass.code,
    teamIdentifier: apple.teamIdentifier,
  }
}

/**
 * Builds the signed `.pkpass`: `pass.json`, the images, their manifest, and the
 * manifest's signature by the pass type's certificate with Apple's WWDR
 * intermediate (`passkit-generator`).
 */
export const buildApplePass = (
  pass: TicketPass,
  apple: AppleWalletOptions,
  images: PassImages,
): Buffer =>
  new PKPass(
    {
      ...images,
      'pass.json': Buffer.from(JSON.stringify(buildApplePassJson(pass, apple))),
    },
    {
      signerCert: apple.certificate,
      signerKey: apple.key,
      ...(apple.keyPassphrase
        ? { signerKeyPassphrase: apple.keyPassphrase }
        : {}),
      wwdr: apple.wwdr ?? APPLE_WWDR_G4,
    },
  ).getAsBuffer()
