import { describe, expect, it } from 'vitest'

import { shouldAskPartyNames } from '../src/api/registrations'
import { countSeats } from '../src/lib/capacity'
import { MOST_PARTY_ROWS, validateParty } from '../src/server/party'

const family = [
  { ageGroup: 'adult' },
  { ageGroup: 'minor' },
  { ageGroup: 'minor' },
]

describe('the seats a party takes', () => {
  it('counts everyone, the registrant too, unless the event says otherwise', () => {
    expect(countSeats({}, family)).toBe(4)
    expect(countSeats({ party: { countMinors: true } }, family)).toBe(4)
    expect(countSeats({}, null)).toBe(1)
  })

  it('counts only the registrant and the adults where minors take no seat', () => {
    expect(countSeats({ party: { countMinors: false } }, family)).toBe(2)
  })
})

describe('whether a registration names its party', () => {
  it('is numbers only unless the event asks', () => {
    expect(shouldAskPartyNames({})).toBe(false)
    expect(shouldAskPartyNames({ party: { askNames: true } })).toBe(true)
  })

  it('always names where the event has a waiver or lodging', () => {
    expect(shouldAskPartyNames({ askedWaiver: 7 })).toBe(true)
    expect(shouldAskPartyNames({ lodging: { offer: 'optional' } })).toBe(true)
    expect(shouldAskPartyNames({ lodging: { offer: 'none' } })).toBe(false)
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
