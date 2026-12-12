import { EVENTS_SLUG } from '../slugs'

/** The member's own bookings, under the account area. */
export const RESERVATIONS_PATH = '/account/reservations'
export const REGISTRATIONS_PATH = '/account/registrations'

/** The site segment the events pages live under. */
export const EVENTS_SEGMENT = 'events'

/** The locale-prefixed path of an event's page. */
export const eventPath = (locale: string, slug: string): string =>
  `/${locale}/${EVENTS_SEGMENT}/${slug}`

/** The file name a calendar subscription and an event's "Add to calendar" answer at. */
const CALENDAR_FILE = 'calendar.ics'

/** The site's or one location's calendar: an API path, since a calendar client reads it with no page. */
export const calendarPath = (locale: string, location?: string): string =>
  `/api/${EVENTS_SLUG}/${CALENDAR_FILE}?locale=${encodeURIComponent(locale)}${location ? `&location=${encodeURIComponent(location)}` : ''}`

/** One event's calendar file, the plugin's endpoint on the events collection. */
export const eventCalendarPath = (locale: string, slug: string): string =>
  `/api/${EVENTS_SLUG}/${encodeURIComponent(slug)}/${CALENDAR_FILE}?locale=${encodeURIComponent(locale)}`

/** The path segment under `/events` the ticket and the desk live at. */
export const CHECK_IN_SEGMENT = 'check-in'

/** The locale-prefixed path a ticket code opens: the guest's ticket, or the desk for staff. */
export const ticketPath = (locale: string, code: string): string =>
  `/${locale}/${EVENTS_SEGMENT}/${CHECK_IN_SEGMENT}/${code}`

/** A ticket link's key (`ticketLinkKey`), opening that ticket without a session; never on the QR, which a camera roll keeps. */
export const TICKET_LINK_PARAM = 'k'

/** A ticket's cancel key (`ticketCancelKey`), which only the guest's own mails carry; the view key never cancels. */
export const TICKET_CANCEL_PARAM = 'c'

/** The ticket's path with the key a link sent to its guest carries, and, in the guest's own mail, the cancel key. */
export const ticketLinkPath = (
  locale: string,
  code: string,
  key: string,
  cancelKey?: string,
): string =>
  `${ticketPath(locale, code)}?${new URLSearchParams({
    [TICKET_LINK_PARAM]: key,
    ...(cancelKey ? { [TICKET_CANCEL_PARAM]: cancelKey } : {}),
  })}`

/** The wallets a ticket may be added to. */
export const WALLETS = ['apple', 'google'] as const
export type Wallet = (typeof WALLETS)[number]

/** Where a ticket is added to a wallet: Apple's `.pkpass` or Google's save page; with the key, no session. */
export const walletPath = (
  code: string,
  wallet: Wallet,
  key?: string,
): string =>
  `/api/registrations/ticket/${code}/wallet/${wallet}${key ? `?${new URLSearchParams({ [TICKET_LINK_PARAM]: key })}` : ''}`

/** A wallet's badge in a language: SVG for a page, PNG for a message, since mail clients drop SVG. */
export const walletBadgePath = (
  wallet: Wallet,
  locale: string,
  format: 'png' | 'svg',
): string =>
  `/api/registrations/wallet/badge/${wallet}?${new URLSearchParams({ format, locale })}`

/**
 * The path a ticket's QR encodes, with no locale: the scanning phone opens it
 * in its own language, so a volunteer works the desk in theirs.
 */
export const scanPath = (code: string): string =>
  `/${EVENTS_SEGMENT}/${CHECK_IN_SEGMENT}/${code}`

/** The locale-prefixed path of the desk: the events with registrations, for staff. */
export const checkInPath = (locale: string): string =>
  `/${locale}/${EVENTS_SEGMENT}/${CHECK_IN_SEGMENT}`

/** The locale-prefixed path of one event's desk list. The same segment as a ticket code; the page tells the two apart. */
export const eventCheckInPath = (
  locale: string,
  eventId: number | string,
): string => `/${locale}/${EVENTS_SEGMENT}/${CHECK_IN_SEGMENT}/${eventId}`

/** The segment the house desk lives under, and its own. */
export const STAYS_SEGMENT = 'stays'
export const STAY_CHECK_IN_SEGMENT = 'check-in'

/** A visitor's stay, opened by the key its mails carry. */
export const visitorStayPath = (
  locale: string,
  stay: number | string,
  key: string,
): string =>
  `/${locale}/${STAYS_SEGMENT}/${encodeURIComponent(String(stay))}?${new URLSearchParams({ key })}`

/** The house desk's front page: the houses whose desk the reader works. */
export const stayCheckInPath = (locale: string): string =>
  `/${locale}/${STAYS_SEGMENT}/${STAY_CHECK_IN_SEGMENT}`

/** One house's day at its desk; today on its clock without a day. */
export const houseDayPath = (
  locale: string,
  house: number | string,
  day?: string,
): string =>
  `${stayCheckInPath(locale)}/${encodeURIComponent(String(house))}${day ? `?${new URLSearchParams({ day })}` : ''}`

/** One stay's sheet at its house's desk. */
export const houseStayPath = (
  locale: string,
  house: number | string,
  stay: number | string,
): string =>
  `${stayCheckInPath(locale)}/${encodeURIComponent(String(house))}/${encodeURIComponent(String(stay))}`

/**
 * The site paths the module's pages occupy; the app mounts a page at each.
 * Everything beneath `/events` and `/stays` is the module's (the house
 * desk and a visitor's stay are under `/stays`), and each segment itself is
 * editorial, as with locations.
 */
export const RESERVATION_PATHS = [
  RESERVATIONS_PATH,
  REGISTRATIONS_PATH,
  `/${EVENTS_SEGMENT}/*`,
  `/${STAYS_SEGMENT}/*`,
] as const
