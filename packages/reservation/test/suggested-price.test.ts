import { describe, expect, it } from 'vitest'

import type { Field, Option } from 'payload'
import { fieldAffectsData, fieldHasSubFields } from 'payload/shared'

import { pricingField } from '../src/fields/pricing'
import { quoteBooking } from '../src/lib/pricing'
import {
  type ReservationMessages,
  getReservationMessages,
} from '../src/messages'
import { enTranslations } from '../src/translations/languages/en'

/** The stored values a `pricing` group's `mode` select offers. */
const getModes = (group: Field): string[] => {
  const fields = fieldHasSubFields(group) ? group.fields : []
  const mode = fields.find(
    (field) => fieldAffectsData(field) && field.name === 'mode',
  )
  const options: Option[] = mode?.type === 'select' ? mode.options : []
  return options.map((option) =>
    typeof option === 'string' ? option : option.value,
  )
}

describe('a price the guest chooses, with an amount suggested', () => {
  it('is the mode `suggested`, which an event offers and a stay does not', () => {
    expect(
      getModes(pricingField({ currency: 'usd', description: '' })),
    ).toEqual(['free', 'fixed', 'sliding', 'suggested'])
    expect(
      getModes(
        pricingField({ currency: 'usd', description: '', nights: true }),
      ),
    ).toEqual(['free', 'fixed', 'sliding'])
    expect(
      getModes(
        pricingField({
          currency: 'usd',
          description: '',
          inheritable: true,
          nights: true,
        }),
      ),
    ).toEqual(['inherit', 'free', 'fixed', 'sliding'])
    // Zero allowed unless a minimum is set.
    const suggested = {
      amount: 1500,
      currency: 'usd',
      mode: 'suggested' as const,
      settlement: 'on-arrival' as const,
      unit: 'per-person' as const,
    }
    expect(quoteBooking(suggested, { chosen: 0, guestCount: 2 })).toBe(0)
    expect(() =>
      quoteBooking(
        { ...suggested, minimum: 500 },
        { chosen: 100, guestCount: 1 },
      ),
    ).toThrow(expect.objectContaining({ problem: 'belowMinimum' }))
  })

  it('is worded in the panel and to a guest without the word donation', async () => {
    expect(enTranslations.reservation['pricing.modes.suggested']).toBe(
      'Suggested amount: the guest chooses, zero allowed unless a minimum is set',
    )
    const { reservation } = (await getReservationMessages(
      'en',
    )) as ReservationMessages
    const { price } = reservation.event
    expect(price.suggested).toBe(
      '{unit, select, party {Suggested: {amount} per party} person {Suggested: {amount} per person} partySession {Suggested: {amount} per party per session} personSession {Suggested: {amount} per person per session} other {Suggested: {amount}}}',
    )
    expect(price.chosen).toBe('You choose the amount')
    expect(reservation.money.chosenAmount).toBe(
      'Your amount {unit, select, party {per party} partyNight {per party per night} personNight {per person per night} partySession {per party per session} personSession {per person per session} other {per person}}{minimum, select, none {} other {, at least {minimum}}}{suggested, select, none {} other { (suggested {suggested})}}',
    )
    expect(
      JSON.stringify([
        price,
        reservation.money.chosenAmount,
        enTranslations.reservation['pricing.amountDescription'],
        enTranslations.reservation['registrations.chosenAmountDescription'],
      ]),
    ).not.toMatch(/donation|contribution/i)
  })
})
