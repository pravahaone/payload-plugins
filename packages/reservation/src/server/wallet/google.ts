import { createHmac } from 'node:crypto'
import { importPKCS8, SignJWT } from 'jose'

import { formatMessage } from '@pravahaone/payload-messaging/server'
import { onZoneClock } from '@pravahaone/shared/zones'

import type { GoogleWalletOptions } from '../../options'
import type { TicketPass } from './content'

/** Google's page a signed pass is saved from, which adds it to the phone. */
export const GOOGLE_SAVE_URL = 'https://pay.google.com/gp/v/save/'

/**
 * Returns an instant as the venue's local time with its offset: Google shows
 * the part before the offset as the venue's local time, so a UTC instant would
 * show UTC's hour.
 */
const atVenue = (instant: string, timeZone: string): string =>
  onZoneClock(instant, timeZone).toISOString()

/** How long before each session the pass shows, as for the Apple pass. */
const VALID_BEFORE_MS = 2 * 60 * 60 * 1000

/**
 * The label of the event's class id after the issuer's: an HMAC of the event's
 * id and the pass's language, so no internal id leaves the app, and each
 * language has its own class (Google keeps a class as it was first saved).
 */
const CLASS_HMAC_INFO = 'pravaha:reservation-wallet-class:v1'

export const googleClassSuffix = (
  secret: string,
  eventId: string,
  locale: string,
): string =>
  `event-${createHmac(
    'sha256',
    createHmac('sha256', secret).update(CLASS_HMAC_INFO).digest(),
  )
    .update(`${eventId}:${locale}`)
    .digest('hex')
    .slice(0, 24)}`

const localized = (locale: string, value: string) => ({
  defaultValue: { language: locale, value },
})

/**
 * Builds what the save link carries: the event as a ticket class and the
 * guest's ticket as its object, which Google creates on the first save, so no
 * call to Google's API is made. The QR code is the ticket's, with the check-in
 * code beneath it. Google fetches the logo from `logoUrl`, which must be public
 * HTTPS; without one the pass has none.
 */
export const googlePassPayload = (
  pass: TicketPass,
  google: Pick<GoogleWalletOptions, 'issuerId'>,
  { logoUrl, secret }: { logoUrl?: string; secret: string },
) => {
  const { labels, locale, sessions } = pass
  const first = sessions[0]
  const last = sessions.at(-1)
  const classId = `${google.issuerId}.${googleClassSuffix(secret, pass.event.id, locale)}`
  const attending =
    pass.guests > 1
      ? `${pass.holder} · ${formatMessage(locale, labels.guests, { count: pass.guests })}`
      : pass.holder
  return {
    eventTicketClasses: [
      {
        ...(first && last
          ? {
              dateTime: {
                end: atVenue(last.end, pass.timeZone),
                start: atVenue(first.start, pass.timeZone),
              },
            }
          : {}),
        eventName: localized(locale, pass.event.title),
        hexBackgroundColor: pass.colors.background,
        id: classId,
        issuerName: pass.organization,
        ...(logoUrl ? { logo: { sourceUri: { uri: logoUrl } } } : {}),
        reviewStatus: 'UNDER_REVIEW',
        ...(pass.venue
          ? { venue: { name: localized(locale, pass.venue.name) } }
          : {}),
      },
    ],
    eventTicketObjects: [
      {
        barcode: {
          alternateText: pass.checkInCode ?? pass.code,
          type: 'QR_CODE',
          value: pass.scanUrl,
        },
        classId,
        id: `${google.issuerId}.${pass.code}`,
        linksModuleData: {
          uris: [
            {
              description: labels.ticketLink,
              id: 'ticket',
              uri: pass.ticketUrl,
            },
          ],
        },
        state: 'ACTIVE',
        textModulesData: [
          {
            body: sessions
              .map((session) =>
                [session.label, session.text, session.place]
                  .filter(Boolean)
                  .join(' · '),
              )
              .join('\n'),
            header: sessions.length > 1 ? labels.sessions : labels.when,
            id: 'sessions',
          },
          { body: attending, header: labels.party, id: 'attending' },
        ],
        ticketHolderName: pass.holder,
        ticketNumber: pass.code,
        ...(first && last
          ? {
              validTimeInterval: {
                end: { date: last.end },
                start: {
                  date: new Date(
                    Date.parse(first.start) - VALID_BEFORE_MS,
                  ).toISOString(),
                },
              },
            }
          : {}),
      },
    ],
  }
}

/**
 * Builds the link a ticket is saved to Google Wallet from: the pass as a JWT
 * signed with the issuer's service account (`jose`), on Google's save page.
 * `origin` is the app's, which Google checks the link came from.
 */
export const googleSaveUrl = async (
  pass: TicketPass,
  google: GoogleWalletOptions,
  options: { logoUrl?: string; origin: string; secret: string },
): Promise<string> => {
  const key = await importPKCS8(google.serviceAccount.privateKey, 'RS256')
  const jwt = await new SignJWT({
    origins: [options.origin],
    payload: googlePassPayload(pass, google, options),
    typ: 'savetowallet',
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setAudience('google')
    .setIssuedAt()
    .setIssuer(google.serviceAccount.clientEmail)
    .sign(key)
  return `${GOOGLE_SAVE_URL}${jwt}`
}
