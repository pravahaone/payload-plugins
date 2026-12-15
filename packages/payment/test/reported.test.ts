import { describe, expect, it } from 'vitest'

import {
  checkDetailsOf,
  checkKeyOf,
  isRoutingNumber,
  referenceKeyOf,
  zelleNumberOf,
} from '../src/lib/reported'

const NOW = Date.parse('2026-10-06T12:00:00Z')

describe('a Zelle transaction number as typed', () => {
  it('takes out spaces and dashes and keeps the case it was typed in', () => {
    expect(zelleNumberOf(' CTI-qwr tzpklm ')).toBe('CTIqwrtzpklm')
    expect(zelleNumberOf('310 0000 0017')).toBe('31000000017')
  })

  it('is no number when it is too short, too long or not letters and digits', () => {
    expect(zelleNumberOf('1234567')).toBeNull()
    expect(zelleNumberOf('x'.repeat(25))).toBeNull()
    expect(zelleNumberOf('CTI#qwrtzpklm')).toBeNull()
    expect(zelleNumberOf(31000000017)).toBeNull()
  })

  it('matches the statement whatever case either side wrote it in', () => {
    // The sender's bank shows capitals; the receiving bank's statement title-cases.
    expect(referenceKeyOf('CTIqwrtzpklm')).toBe(referenceKeyOf('Ctiqwrtzpklm'))
    expect(referenceKeyOf(null)).toBeNull()
    expect(referenceKeyOf('  ')).toBeNull()
  })

  it('matches the statement with or without the sending bank’s code', () => {
    // One bank shows its sender all twelve, another only the last nine.
    expect(referenceKeyOf('k4m2xq7tz')).toBe(referenceKeyOf('BACk4m2xq7tz'))
    expect(referenceKeyOf('k4m2xq7tz')).toBe(referenceKeyOf('Back4m2xq7tz'))
    expect(referenceKeyOf('2ZKk4m2xq7tz')).toBe('k4m2xq7tz')
    expect(referenceKeyOf('31000000017')).toBe('31000000017')
    expect(referenceKeyOf('310000000172')).toBe('310000000172')
  })
})

describe('a check as its writer describes it', () => {
  it('knows a routing number by its check digit and its prefix', () => {
    expect(isRoutingNumber('021000021')).toBe(true)
    expect(isRoutingNumber('021000022')).toBe(false)
    expect(isRoutingNumber('000000000')).toBe(false)
    // A valid check digit under a prefix no bank is given.
    expect(isRoutingNumber('500000005')).toBe(false)
    expect(isRoutingNumber('02100002')).toBe(false)
  })

  it('tidies what was typed: spaces out, the number without its leading zeros', () => {
    expect(
      checkDetailsOf(
        {
          accountLast4: ' 6789',
          bank: ' First Bank ',
          number: '001 234',
          routing: '021 000 021',
          writtenOn: '2026-10-01',
        },
        NOW,
      ),
    ).toEqual({
      check: {
        accountLast4: '6789',
        bank: 'First Bank',
        number: '1234',
        routing: '021000021',
        writtenOn: '2026-10-01',
      },
    })
  })

  it('names the first part that cannot be right', () => {
    const good = {
      accountLast4: '6789',
      number: '1234',
      routing: '021000021',
      writtenOn: '2026-10-01',
    }
    expect(checkDetailsOf({ ...good, routing: '123456789' }, NOW)).toEqual({
      problem: 'routing',
    })
    expect(checkDetailsOf({ ...good, accountLast4: '12345' }, NOW)).toEqual({
      problem: 'accountLast4',
    })
    expect(checkDetailsOf({ ...good, number: '0000' }, NOW)).toEqual({
      problem: 'number',
    })
    expect(checkDetailsOf({ ...good, writtenOn: '2024-01-01' }, NOW)).toEqual({
      problem: 'writtenOn',
    })
    // Post-dated by a month is still a check; by a year it is not.
    expect(
      'check' in checkDetailsOf({ ...good, writtenOn: '2026-11-06' }, NOW),
    ).toBe(true)
    expect(checkDetailsOf({ ...good, writtenOn: '2027-10-06' }, NOW)).toEqual({
      problem: 'writtenOn',
    })
  })

  it('keys a check by its bank, its account digits and its number', () => {
    expect(
      checkKeyOf({
        accountLast4: '6789',
        number: '1234',
        routing: '021000021',
      }),
    ).toBe('check:021000021:6789:1234')
  })
})
