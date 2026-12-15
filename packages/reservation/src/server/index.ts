/**
 * The plugin's server-side functions for the app: the event readers, the
 * registration and stay placement, the check-in, and the ticket and wallet
 * links.
 *
 * @packageDocumentation
 */
export { eventServer } from './events'
export { fits, heldSeats, placeRegistration } from './registration-placement'
export { lodgingNights } from './lodging'
export { largestPartyAt } from './party'
export { recordCheckInPayment, undoCheckIn } from './check-in'
export { readCalendar } from './calendar'
export { checkInAnswer } from './check-in-answer'
export { houseDay, housesOf, houseStay, type House } from './stay-check-in'
export { checkInOf, checkInEventsOf, type CheckIn } from './event-check-in'
export {
  checkInGuestsAnywhere,
  checkInGuestsAt,
  manageBookings,
} from '../access/predicates'
export { changeRegistration } from './registration-change'
export { ticketLinkKey, verifyTicketLinkKey } from './ticket-code'
export { walletLinks } from './wallet/links'
export { placeStay } from './stay-placement'
export { clearHostedGuestContact } from './hosted-guests'
