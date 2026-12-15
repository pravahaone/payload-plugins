import { describe, expect, it } from 'vitest'

import {
  type ReservationMessages,
  getReservationMessages as messagesIn,
} from '../src/messages'

describe("the module's English words for an event's registration", () => {
  it('say register and registration', async () => {
    const { reservation } = (await messagesIn('en')) as ReservationMessages
    const { errors, form, placed } = reservation.registrations
    expect(errors.cancel).toBe('Could not cancel this registration.')
    expect(errors.submit).toBe('Could not submit your registration.')
    expect(placed.confirmedWithStay).toBe(
      'Registration confirmed. Your stay is requested and will be confirmed by a coordinator.',
    )
    expect(placed.confirmed).toBe('Registration confirmed.')
    expect(form.title).toBe('Register for an event')
    expect(form.description).toBe(
      'Register for an upcoming event. A request within capacity is confirmed at once; a full session puts you on the waitlist.',
    )
    expect(form.none).toBe('No events are open for registration right now.')
    expect(form.submit).toBe('Register')
  })
})
