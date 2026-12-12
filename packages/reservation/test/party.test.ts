import { describe, expect, it } from 'vitest'

import { asksNames } from '../src/api/registrations'
import { seatsOf } from '../src/lib/capacity'
import { MOST_PARTY_ROWS, validateParty } from '../src/server/party'

const family = [
  { ageGroup: 'adult' },
  { ageGroup: 'minor' },
  { ageGroup: 'minor' },
]

describe('the seats a party takes', () => {
  it('counts everyone, the registrant too, unless the event says otherwise', () => {
    expect(seatsOf({}, family)).toBe(4)
    expect(seatsOf({ party: { countMinors: true } }, family)).toBe(4)
    expect(seatsOf({}, null)).toBe(1)
  })

  it('counts only the registrant and the adults where minors take no seat', () => {
    expect(seatsOf({ party: { countMinors: false } }, family)).toBe(2)
  })
})

describe('whether a registration names its party', () => {
  it('is numbers only unless the event asks', () => {
    expect(asksNames({})).toBe(false)
    expect(asksNames({ party: { askNames: true } })).toBe(true)
  })

  it('always names where the event has a waiver or lodging', () => {
    expect(asksNames({ askedWaiver: 7 })).toBe(true)
    expect(asksNames({ lodging: { offer: 'optional' } })).toBe(true)
    expect(asksNames({ lodging: { offer: 'none' } })).toBe(false)
  })
})

describe('the rows a request may send', () => {
  const rows = (count: number) =>
    Array.from({ length: count }, () => ({ ageGroup: 'adult' }))
  const payload = { config: { custom: {} } } as never

  it(`takes up to ${MOST_PARTY_ROWS}, and refuses more before reading any`, () => {
    expect(validateParty(payload, rows(MOST_PARTY_ROWS))).toHaveLength(
      MOST_PARTY_ROWS,
    )
    expect(() => validateParty(payload, rows(MOST_PARTY_ROWS + 1))).toThrow(
      /at most 101 people/,
    )
  })
})
