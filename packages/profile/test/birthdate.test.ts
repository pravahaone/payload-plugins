import { describe, expect, it } from 'vitest'

import {
  formatBirthdate,
  parseBirthdate,
  validateBirthdateParts,
} from '../src/lib'
import { getAgeStatus } from '../src/lib/birthdate'

// Birthdate arithmetic is the kind of code that is obviously right and wrong at
// every boundary. Everything here takes an injected `now`/`today` precisely so
// the boundaries can be pinned: a suite that reads the real clock passes for
// 364 days a year.

const utc = (iso: string) => new Date(`${iso}T12:00:00.000Z`)

describe('validateBirthdateParts: the combination, not the parts', () => {
  it('accepts nothing at all', () => {
    // The whole field is optional. An empty birthdate is not an error.
    expect(validateBirthdateParts({})).toBeNull()
  })

  it('accepts a full date, a month+day with no year, and a year alone', () => {
    const now = utc('2026-08-27')

    expect(
      validateBirthdateParts(
        { birthDay: 15, birthMonth: 3, birthYear: 1985 },
        now,
      ),
    ).toBeNull()
    expect(
      validateBirthdateParts({ birthDay: 15, birthMonth: 3 }, now),
    ).toBeNull()
    expect(validateBirthdateParts({ birthYear: 1985 }, now)).toBeNull()
  })

  it('rejects a day with no month', () => {
    // Not incomplete but meaningless: nothing could complete it without
    // inventing the month.
    expect(validateBirthdateParts({ birthDay: 15 })).toMatch(/needs a month/i)
  })

  it('rejects 30 February, which every per-field range check accepts', () => {
    // month 2 satisfies 1-12, day 30 satisfies 1-31, and the pair is not a
    // date. This is the case that justifies validating the combination at all.
    expect(validateBirthdateParts({ birthDay: 30, birthMonth: 2 })).toMatch(
      /between 1 and 29/i,
    )
  })

  it('accepts 29 February when no year is given', () => {
    // With no year there is no leap year to check against, and refusing would
    // shut out the people whose birthday is awkward everywhere else.
    expect(validateBirthdateParts({ birthDay: 29, birthMonth: 2 })).toBeNull()
  })

  it('rejects 29 February in a stated common year, and accepts it in a leap year', () => {
    expect(
      validateBirthdateParts({ birthDay: 29, birthMonth: 2, birthYear: 1985 }),
    ).toMatch(/between 1 and 28/i)

    expect(
      validateBirthdateParts({ birthDay: 29, birthMonth: 2, birthYear: 1984 }),
    ).toBeNull()
  })

  it('rejects a future date and a future year', () => {
    const now = utc('2026-08-27')

    expect(validateBirthdateParts({ birthYear: 2027 }, now)).toMatch(/future/i)
    expect(
      validateBirthdateParts(
        { birthDay: 1, birthMonth: 12, birthYear: 2026 },
        now,
      ),
    ).toMatch(/future/i)

    // Same year, earlier month: fine. The year check alone must not reject it.
    expect(
      validateBirthdateParts(
        { birthDay: 1, birthMonth: 1, birthYear: 2026 },
        now,
      ),
    ).toBeNull()
  })

  it('rejects a mistyped year without rejecting old members', () => {
    expect(validateBirthdateParts({ birthYear: 1899 })).toMatch(/1900 or later/)
    expect(validateBirthdateParts({ birthYear: 1900 })).toBeNull()
  })

  it('rejects non-integers', () => {
    expect(validateBirthdateParts({ birthMonth: 3.5 })).toMatch(
      /between 1 and 12/i,
    )
    expect(validateBirthdateParts({ birthYear: 1985.5 })).toMatch(
      /whole number/i,
    )
  })
})

describe('getAgeStatus: three-state, never a boolean', () => {
  const now = utc('2026-08-27')

  it('answers `unknown` with no year, however much else is known', () => {
    // Where a boolean goes wrong either way: `false` locks out adults who
    // declined a year; `true` admits children.
    expect(getAgeStatus({ birthDay: 15, birthMonth: 3 }, 18, now)).toBe(
      'unknown',
    )
    expect(getAgeStatus({}, 18, now)).toBe('unknown')
  })

  it('counts the threshold birthday itself as reaching it', () => {
    // You are 18 on your eighteenth birthday, not the day after.
    expect(
      getAgeStatus({ birthDay: 27, birthMonth: 8, birthYear: 2008 }, 18, now),
    ).toBe('adult')

    // One day later: still a minor.
    expect(
      getAgeStatus({ birthDay: 28, birthMonth: 8, birthYear: 2008 }, 18, now),
    ).toBe('minor')
  })

  it('never grants it early, wherever the member is', () => {
    // 6 PM on 26 August in Chicago is already the 27th in UTC.
    const eveningBefore = new Date('2026-08-27T00:00:00.000Z')
    const born = { birthDay: 27, birthMonth: 8, birthYear: 2008 }
    expect(getAgeStatus(born, 18, eveningBefore)).toBe('minor')
    // Noon UTC is the 27th in every zone from UTC-12 to UTC+11.
    expect(getAgeStatus(born, 18, new Date('2026-08-27T12:00:00.000Z'))).toBe(
      'adult',
    )
  })

  it('is conservative when only the year is known', () => {
    // Treated as born on 31 December, so someone whose threshold birthday
    // falls later this year reads as `minor` until the year carries them over.
    // Rounding the other way would admit children for up to twelve months.
    expect(getAgeStatus({ birthYear: 2008 }, 18, now)).toBe('minor')
    expect(getAgeStatus({ birthYear: 2007 }, 18, now)).toBe('adult')
  })

  it('survives a numeric-string year instead of concatenating it', () => {
    // A year that arrives as a string must not concatenate: `'1985' + 18` is
    // `'198518'`, and every account would read as a minor and lose its
    // marketing consent, silently. Cast through `unknown` because the type
    // says `number` and the test is about when it is not.
    const stringy = {
      birthDay: '27',
      birthMonth: '8',
      birthYear: '2008',
    } as unknown as Parameters<typeof getAgeStatus>[0]

    expect(getAgeStatus(stringy, 18, now)).toBe('adult')
    expect(
      getAgeStatus(
        { birthYear: '2008' } as unknown as Parameters<typeof getAgeStatus>[0],
        18,
        now,
      ),
    ).toBe('minor')
  })

  it('treats an unparseable year as unknown, never as minor', () => {
    // The safe direction: garbage in must not withdraw somebody's consent.
    expect(
      getAgeStatus(
        { birthYear: 'not a year' } as unknown as Parameters<
          typeof getAgeStatus
        >[0],
        18,
        now,
      ),
    ).toBe('unknown')
  })

  it('uses the last day of a KNOWN month rather than 31 December', () => {
    // Year and month is more precise than year alone: someone born March 2008
    // is treated as born 31 March, not 31 December, nine months sooner.
    const marchBorn = { birthMonth: 3, birthYear: 2008 }

    expect(getAgeStatus(marchBorn, 18, utc('2026-03-15'))).toBe('minor')
    expect(getAgeStatus(marchBorn, 18, utc('2026-04-01'))).toBe('adult')

    // Year alone keeps the 31 December assumption.
    expect(getAgeStatus({ birthYear: 2008 }, 18, utc('2026-04-01'))).toBe(
      'minor',
    )
    expect(getAgeStatus({ birthYear: 2008 }, 18, utc('2027-01-01'))).toBe(
      'adult',
    )
  })

  it('gets February right, where a flat 31 would not', () => {
    // A flat "day 31" puts a February birthday on a date that does not exist,
    // and `Date.UTC` rolls it into March, delaying adulthood by days.
    expect(
      getAgeStatus({ birthMonth: 2, birthYear: 2008 }, 18, utc('2026-02-28')),
    ).toBe('minor')
    expect(
      getAgeStatus({ birthMonth: 2, birthYear: 2008 }, 18, utc('2026-03-01')),
    ).toBe('adult')

    // 2009 is a common year, so the 28th is the last day and the threshold
    // birthday falls on it.
    expect(
      getAgeStatus({ birthMonth: 2, birthYear: 2009 }, 18, utc('2027-02-28')),
    ).toBe('adult')
  })

  it('honors a threshold other than 18', () => {
    expect(getAgeStatus({ birthYear: 2011 }, 13, now)).toBe('adult')
    expect(getAgeStatus({ birthYear: 2014 }, 13, now)).toBe('minor')
  })

  it('treats a threshold of 0 as "nobody is a minor"', () => {
    // Without the short-circuit, the 31 December assumption puts a year-only
    // birthdate's threshold later this year and answers `minor`, "not yet zero
    // years old", restricting every account where restrictions are off.
    expect(getAgeStatus({ birthYear: 2026 }, 0, now)).toBe('adult')
    expect(
      getAgeStatus({ birthDay: 1, birthMonth: 1, birthYear: 2026 }, 0, now),
    ).toBe('adult')

    // `unknown` still wins over the short-circuit: no year is no answer, whatever
    // the threshold.
    expect(getAgeStatus({}, 0, now)).toBe('unknown')
  })
})

describe('formatBirthdate', () => {
  it('uses ISO 8601 notation, including `--MM-DD` for a yearless date', () => {
    // `--03-15` is ISO 8601's own notation for a recurring date, not ours.
    expect(
      formatBirthdate({ birthDay: 15, birthMonth: 3, birthYear: 1985 }),
    ).toBe('1985-03-15')
    expect(formatBirthdate({ birthDay: 15, birthMonth: 3 })).toBe('--03-15')
    expect(formatBirthdate({ birthYear: 1985 })).toBe('1985')
    expect(formatBirthdate({})).toBeNull()
  })
})

describe('parseBirthdate: the inverse of formatBirthdate', () => {
  it('⚠️ ROUND-TRIPS EVERY SHAPE, which is the invariant the storage depends on', () => {
    // The birthdate is one encrypted column holding the formatted string, so
    // `format` writes and `parse` reads; a drift between them would corrupt
    // every birthdate on its next save, and nothing else would notice.
    const shapes = [
      { birthDay: 15, birthMonth: 3, birthYear: 1985 },
      { birthDay: 15, birthMonth: 3, birthYear: null },
      { birthDay: null, birthMonth: 3, birthYear: 1985 },
      { birthDay: null, birthMonth: null, birthYear: 1985 },
      { birthDay: 29, birthMonth: 2, birthYear: null },
    ]

    for (const parts of shapes) {
      const formatted = formatBirthdate(parts)
      const parsed = parseBirthdate(formatted)

      expect({
        birthDay: parsed.birthDay ?? null,
        birthMonth: parsed.birthMonth ?? null,
        birthYear: parsed.birthYear ?? null,
      }).toEqual(parts)
    }
  })

  it('returns empty parts rather than throwing for anything unreadable', () => {
    // The decryption-failure path: `decryptValue` returns null for a retired
    // key or a tampered value, which must read as no birthday, not a throw.
    expect(parseBirthdate(null)).toEqual({})
    expect(parseBirthdate(undefined)).toEqual({})
    expect(parseBirthdate('')).toEqual({})
    expect(parseBirthdate('not a date')).toEqual({})
    expect(parseBirthdate('15/03/1985')).toEqual({})
  })

  it('accepts the year-and-month form as well', () => {
    expect(parseBirthdate('1985-03')).toEqual({
      birthDay: null,
      birthMonth: 3,
      birthYear: 1985,
    })
  })
})
