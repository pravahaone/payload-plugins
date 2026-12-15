/**
 * Who a booking is for: a member's own, a guest staff booked (`hosted`), or a
 * visitor who booked themselves.
 */
export type Booker = 'hosted' | 'member' | 'visitor'

/**
 * Returns who a booking is for: a booking with an account is the member's; one
 * without is a guest's, `hosted` where staff booked it (`bookedBy`) and a
 * visitor's own where nobody signed in did.
 */
export const getBooker = (booking: {
  bookedBy?: unknown
  customer?: unknown
}): Booker =>
  booking.customer ? 'member' : booking.bookedBy ? 'hosted' : 'visitor'
