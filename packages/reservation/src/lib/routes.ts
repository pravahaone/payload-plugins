import { EVENTS_SLUG } from '../slugs'

/** The member's own bookings, under the account area. */
export const RESERVATIONS_PATH = '/account/reservations'
export const REGISTRATIONS_PATH = '/account/registrations'

/** The path segment the event pages are under. */
export const EVENTS_SEGMENT = 'events'

/** Returns the locale-prefixed path of an event's page. */
export const buildEventPath = (locale: string, slug: string): string =>
  `/${locale}/${EVENTS_SEGMENT}/${slug}`

/** The file name of a calendar subscription and of "Add to calendar". */
const CALENDAR_FILE = 'calendar.ics'

/** Returns the API path of the app's or one location's calendar. */
export const buildCalendarPath = (locale: string, location?: string): string =>
  `/api/${EVENTS_SLUG}/${CALENDAR_FILE}?locale=${encodeURIComponent(locale)}${location ? `&location=${encodeURIComponent(location)}` : ''}`

/** Returns the API path of one event's calendar file. */
export const buildEventCalendarPath = (locale: string, slug: string): string =>
  `/api/${EVENTS_SLUG}/${encodeURIComponent(slug)}/${CALENDAR_FILE}?locale=${encodeURIComponent(locale)}`

/** The path segment under `/events` of the ticket and the check-in desk. */
export const CHECK_IN_SEGMENT = 'check-in'

/** Returns the path a ticket code opens: the ticket, or the desk for staff. */
export const buildTicketPath = (locale: string, code: string): string =>
  `/${locale}/${EVENTS_SEGMENT}/${CHECK_IN_SEGMENT}/${code}`

/**
 * The query parameter of the key that opens a ticket without a session
 * (`computeTicketLinkKey`); never in the QR code, which photos keep.
 */
export const TICKET_LINK_PARAM = 'k'

/** The query parameter of the cancel key, only in the guest's own emails. */
export const TICKET_CANCEL_PARAM = 'c'

/** Returns a ticket's path with its link key and, if given, its cancel key. */
export const buildTicketLinkPath = (
  locale: string,
  code: string,
  key: string,
  cancelKey?: string,
): string =>
  `${buildTicketPath(locale, code)}?${new URLSearchParams({
    [TICKET_LINK_PARAM]: key,
    ...(cancelKey ? { [TICKET_CANCEL_PARAM]: cancelKey } : {}),
  })}`

/** The wallets a ticket may be added to. */
export const WALLETS = ['apple', 'google'] as const
export type Wallet = (typeof WALLETS)[number]

/** Returns the path that adds a ticket to a wallet; with `key`, no session. */
export const buildWalletPath = (
  code: string,
  wallet: Wallet,
  key?: string,
): string =>
  `/api/registrations/ticket/${code}/wallet/${wallet}${key ? `?${new URLSearchParams({ [TICKET_LINK_PARAM]: key })}` : ''}`

/** Returns a wallet badge's path: SVG for a page, PNG for an email. */
export const buildWalletBadgePath = (
  wallet: Wallet,
  locale: string,
  format: 'png' | 'svg',
): string =>
  `/api/registrations/wallet/badge/${wallet}?${new URLSearchParams({ format, locale })}`

/**
 * Returns the path a ticket's QR code holds, with no locale: the scanning phone
 * opens it in its own language, so a volunteer works the desk in theirs.
 */
export const buildScanPath = (code: string): string =>
  `/${EVENTS_SEGMENT}/${CHECK_IN_SEGMENT}/${code}`

/** Returns the path of the check-in desk's list of events, for staff. */
export const buildCheckInPath = (locale: string): string =>
  `/${locale}/${EVENTS_SEGMENT}/${CHECK_IN_SEGMENT}`

/** Returns the path of one event's check-in list, beside the ticket codes. */
export const buildEventCheckInPath = (
  locale: string,
  eventId: number | string,
): string => `/${locale}/${EVENTS_SEGMENT}/${CHECK_IN_SEGMENT}/${eventId}`

/** The path segment of the house check-in desk and of a visitor's stay. */
export const STAYS_SEGMENT = 'stays'
export const STAY_CHECK_IN_SEGMENT = 'check-in'

/** Returns the path of a visitor's stay, with the key its emails carry. */
export const buildVisitorStayPath = (
  locale: string,
  stay: number | string,
  key: string,
): string =>
  `/${locale}/${STAYS_SEGMENT}/${encodeURIComponent(String(stay))}?${new URLSearchParams({ key })}`

/** Returns the path of the house check-in desk's list of houses. */
export const buildStayCheckInPath = (locale: string): string =>
  `/${locale}/${STAYS_SEGMENT}/${STAY_CHECK_IN_SEGMENT}`

/** Returns the path of one house's day at its desk; today without `day`. */
export const buildHouseDayPath = (
  locale: string,
  house: number | string,
  day?: string,
): string =>
  `${buildStayCheckInPath(locale)}/${encodeURIComponent(String(house))}${day ? `?${new URLSearchParams({ day })}` : ''}`

/** Returns the path of one stay's page at its house's check-in desk. */
export const buildHouseStayPath = (
  locale: string,
  house: number | string,
  stay: number | string,
): string =>
  `${buildStayCheckInPath(locale)}/${encodeURIComponent(String(house))}/${encodeURIComponent(String(stay))}`

/**
 * The page paths the plugin's pages use; the app mounts a page at each. The
 * `/events` and `/stays` pages themselves are the app's own content.
 */
export const RESERVATION_PATHS = [
  RESERVATIONS_PATH,
  REGISTRATIONS_PATH,
  `/${EVENTS_SEGMENT}/*`,
  `/${STAYS_SEGMENT}/*`,
] as const
