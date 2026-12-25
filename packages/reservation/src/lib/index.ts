/**
 * Helpers and constants with no Payload or Node.js dependency, importable
 * from client components.
 *
 * @packageDocumentation
 */
export { STAY_PURPOSES } from './stay-purposes'
export { canSeatParty } from './capacity'
export { hasNamesOnFile } from './names'
export type { GuestSuggestion } from './guest-suggestions'
export {
  buildCalendarPath,
  CHECK_IN_SEGMENT,
  buildCheckInPath,
  buildEventCalendarPath,
  buildEventCheckInPath,
  buildEventPath,
  EVENTS_SEGMENT,
  STAY_CHECK_IN_SEGMENT,
  buildHouseDayPath,
  buildStayCheckInPath,
  buildHouseStayPath,
  RESERVATION_PATHS,
  RESERVATIONS_PATH,
  REGISTRATIONS_PATH,
  buildScanPath,
  STAYS_SEGMENT,
  TICKET_CANCEL_PARAM,
  TICKET_LINK_PARAM,
  buildTicketLinkPath,
  buildTicketPath,
  buildWalletBadgePath,
  type Wallet,
} from './routes'
export { parseScannedTicketCode } from './ticket'
export { APPLE_WWDR_G4 } from '../server/wallet/wwdr'
export {
  CANCELLABLE_STATUSES,
  SEAT_HOLDING_STATUSES,
  type RegistrationStatus,
} from './registration-status'
export { isWithinSelfServiceWindow } from './is-within-self-service-window'
export {
  isAwaitingVouch,
  countNights,
  PricingError,
  quoteBooking,
  type Pricing,
  type PricingProblem,
} from './pricing'
export { buildIcsCalendar, buildIcsEvent } from './ics'
export type {
  CheckInContact,
  CheckInEvent,
  CheckInRegistration,
  CheckInRow,
  CheckInSession,
} from './check-in'
export type { HouseDay, HouseStay, HouseStayRow } from './stay-check-in'
export { getStayDayBounds } from './stay-day-bounds'
export { getEventNights } from './get-event-nights'
export {
  hasRegistrationClosed,
  isWithinRegistrationWindow,
} from './registration-window'
export { getEventVenue } from './get-event-venue'
export { buildEventJsonLd } from './json-ld'
export { getSessionDays, type SessionDays } from './session-days'
export { getPaymentTiming } from './payment-timing'
