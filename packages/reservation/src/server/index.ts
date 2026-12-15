/**
 * The plugin's server-side functions for the app: the event readers, the
 * registration and stay placement, the check-in, and the ticket and wallet
 * links.
 *
 * @packageDocumentation
 */
export { createEventServer } from './events'
export {
  canSeatPartyAtEvent,
  getHeldSeats,
  placeRegistration,
} from './registration-placement'
export { getLodgingNights } from './lodging'
export { getLargestParty } from './party'
export { recordCheckInPayment, undoCheckIn } from './check-in'
export { getCalendar } from './calendar'
export { getCheckInAnswer } from './get-check-in-answer'
export {
  getHouseDay,
  getHouses,
  getHouseStay,
  type House,
} from './stay-check-in'
export { getCheckIn, getCheckInEvents, type CheckIn } from './event-check-in'
export {
  canCheckInGuestsAnywhere,
  canCheckInGuestsAt,
  canManageBookings,
} from '../access/predicates'
export { changeRegistration } from './registration-change'
export { computeTicketLinkKey, verifyTicketLinkKey } from './ticket-code'
export { buildWalletLinks } from './wallet/links'
export { placeStay } from './stay-placement'
export { clearHostedGuestContact } from './hosted-guests'
