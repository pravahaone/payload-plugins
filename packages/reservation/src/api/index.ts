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
  houseCheckIn,
  houseCheckOut,
  houseMissed,
  houseUndoCheckIn,
  linkedStaysOf,
  recordHousePayment,
  requestStay,
  stayLocations,
  stayPricing,
  staysOf,
  type BookingPayment,
  type PartyMember,
  type StayLocation,
  type StayRow,
} from './stays'
export {
  asksNames,
  cancelRegistration,
  cancelVisitorRegistration,
  changeRegistration,
  checkIn,
  checkInRegistrationByCode,
  guestSuggestions,
  linkedRegistrationsOf,
  openEvents,
  recordCheckInPayment,
  recordCheckInWaiver,
  registrationsOf,
  reportNotRight,
  requestRegistration,
  undoCheckIn,
  walkIn,
  type LinkedBooking,
  type OpenEvent,
  type RegistrationRow,
} from './registrations'
export { startCheckout, type BookingCollection } from './money'
