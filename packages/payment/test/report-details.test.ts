import { describe, expect, it } from 'vitest'

import {
  parseCheckDetails,
  getCheckKey,
  isRoutingNumber,
  getReferenceKey,
  normalizeZelleNumber,
} from '../src/lib/report-details'

const NOW = Date.parse('2026-10-06T12:00:00Z')

describe('a Zelle transaction number as typed', () => {
  it('takes out spaces and dashes and keeps the case it was typed in', () => {
    expect(normalizeZelleNumber(' CTI-qwr tzpklm ')).toBe('CTIqwrtzpklm')
    expect(normalizeZelleNumber('310 0000 0017')).toBe('31000000017')
  })

  it('is no number when it is too short, too long or not letters and digits', () => {
    expect(normalizeZelleNumber('1234567')).toBeNull()
    expect(normalizeZelleNumber('x'.repeat(25))).toBeNull()
    expect(normalizeZelleNumber('CTI#qwrtzpklm')).toBeNull()
    expect(normalizeZelleNumber(31000000017)).toBeNull()
  })

  it('matches the statement whatever case either side wrote it in', () => {
    // The sender's bank shows capitals; the receiving bank's statement title-cases.
    expect(getReferenceKey('CTIqwrtzpklm')).toBe(
      getReferenceKey('Ctiqwrtzpklm'),
    )
    expect(getReferenceKey(null)).toBeNull()
    expect(getReferenceKey('  ')).toBeNull()
  })

  it('matches the statement with or without the sending bank’s code', () => {
    // One bank shows its sender all twelve, another only the last nine.
    expect(getReferenceKey('k4m2xq7tz')).toBe(getReferenceKey('BACk4m2xq7tz'))
    expect(getReferenceKey('k4m2xq7tz')).toBe(getReferenceKey('Back4m2xq7tz'))
    expect(getReferenceKey('2ZKk4m2xq7tz')).toBe('k4m2xq7tz')
    expect(getReferenceKey('31000000017')).toBe('31000000017')
    expect(getReferenceKey('310000000172')).toBe('310000000172')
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
      parseCheckDetails(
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
    expect(parseCheckDetails({ ...good, routing: '123456789' }, NOW)).toEqual({
      problem: 'routing',
    })
    expect(parseCheckDetails({ ...good, accountLast4: '12345' }, NOW)).toEqual({
      problem: 'accountLast4',
    })
    expect(parseCheckDetails({ ...good, number: '0000' }, NOW)).toEqual({
      problem: 'number',
    })
    expect(
      parseCheckDetails({ ...good, writtenOn: '2024-01-01' }, NOW),
    ).toEqual({
      problem: 'writtenOn',
    })
    // Post-dated by a month is still a check; by a year it is not.
    expect(
      'check' in parseCheckDetails({ ...good, writtenOn: '2026-11-06' }, NOW),
    ).toBe(true)
    expect(
      parseCheckDetails({ ...good, writtenOn: '2027-10-06' }, NOW),
    ).toEqual({
      problem: 'writtenOn',
    })
  })

  it('keys a check by its bank, its account digits and its number', () => {
    expect(
      getCheckKey({
        accountLast4: '6789',
        number: '1234',
        routing: '021000021',
      }),
    ).toBe('check:021000021:6789:1234')
  })
})
