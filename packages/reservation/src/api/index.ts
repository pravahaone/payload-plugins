/**
 * The requests the account pages, the booking dialogs, the pay-now button and
 * the check-in desk make, as plain functions without React for any app to
 * call. The React queries in `./client/react` are built on them.
 *
 * @packageDocumentation
 */
export {
  cancelStay,
  cancelVisitorStay,
  changeStay,
  checkInStay,
  checkOutStay,
  recordStayNoShow,
  undoStayCheckIn,
  recordHousePayment,
  requestStay,
  fetchStayPricing,
  type BookingPayment,
  type PartyMember,
  type StayLocation,
  type StayRow,
} from './stays'
export {
  shouldAskPartyNames,
  cancelRegistration,
  cancelVisitorRegistration,
  changeRegistration,
  checkInAttendees,
  fetchCheckInAnswerByCode,
  recordCheckInPayment,
  recordCheckInWaiver,
  reportIncorrectBooking,
  requestRegistration,
  undoCheckIn,
  registerWalkIn,
  type LinkedBooking,
  type OpenEvent,
  type RegistrationRow,
} from './registrations'
export { startBookingCheckout, type BookingCollection } from './money'
