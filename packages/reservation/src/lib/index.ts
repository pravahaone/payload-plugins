/**
 * Helpers and constants with no Payload or Node.js dependency, importable
 * from client components.
 *
 * @packageDocumentation
 */
export { STAY_PURPOSES } from './purposes'
export { partyFits } from './capacity'
export { namesOnFile } from './names'
export type { GuestSuggestion } from './guest-suggestions'
export {
  calendarPath,
  CHECK_IN_SEGMENT,
  checkInPath,
  eventCalendarPath,
  eventCheckInPath,
  eventPath,
  EVENTS_SEGMENT,
  STAY_CHECK_IN_SEGMENT,
  houseDayPath,
  stayCheckInPath,
  houseStayPath,
  RESERVATION_PATHS,
  RESERVATIONS_PATH,
  REGISTRATIONS_PATH,
  scanPath,
  STAYS_SEGMENT,
  TICKET_CANCEL_PARAM,
  TICKET_LINK_PARAM,
  ticketLinkPath,
  ticketPath,
  walletBadgePath,
  type Wallet,
} from './routes'
export { ticketCodeFromScan } from './ticket'
export { APPLE_WWDR_G4 } from '../server/wallet/wwdr'
export {
  CANCELLABLE_STATUSES,
  SEAT_HOLDING_STATUSES,
  type RegistrationStatus,
} from './registration-status'
export { withinSelfServiceWindow } from './window'
export {
  awaitsVouch,
  nightsBetween,
  PricingError,
  quote,
  type Pricing,
  type PricingProblem,
} from './pricing'
export { icsCalendar, icsEvent } from './ics'
export type {
  CheckInContact,
  CheckInEvent,
  CheckInRegistration,
  CheckInRow,
  CheckInSession,
} from './check-in'
export type { HouseDay, HouseStay, HouseStayRow } from './stay-check-in'
export { eventNights } from './event-nights'
export { eventPlace } from './event-place'
export { eventJsonLd } from './json-ld'
export { paymentTimingOf } from './payment-timing'
