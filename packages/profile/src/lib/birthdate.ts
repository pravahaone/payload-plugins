/**
 * A birthdate as three integers, any of which may be absent; never a `Date`,
 * which shifts a day for a viewer west of UTC and cannot hold a missing year.
 */
type BirthdateParts = {
  birthDay?: null | number
  birthMonth?: null | number
  birthYear?: null | number
}

/**
 * Three-state, never a boolean: with no year there is no answer, and `false`
 * would lock out adults as surely as `true` would admit children.
 */
export type AgeStatus = 'adult' | 'minor' | 'unknown'

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/**
 * Days in a month. February has 29 when the year is unknown, so a leap-day
 * birthday can be entered without one.
 */
const daysInMonth = (month: number, year?: null | number): number => {
  if (month !== 2) return DAYS_IN_MONTH[month - 1]!
  if (year === null || year === undefined) return 29
  return isLeapYear(year) ? 29 : 28
}

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

/** The earliest year accepted; an earlier one is taken for a typo. */
export const EARLIEST_BIRTH_YEAR = 1900

/**
 * Returns what is wrong with the combination, as a message for the person
 * filling in the form, or `null` when it is a date or empty. Parts each in
 * range are not enough: 30 February is no date, and a day without a month means
 * nothing. `now` is a parameter, here and below, so the clock can be set in a
 * test.
 */
export const validateBirthdateParts = (
  parts: BirthdateParts,
  now: Date = new Date(),
): null | string => {
  // A numeric string is judged as its number, as in `getAgeStatus`.
  const numeric = (value: null | number | undefined): null | number => {
    if (value === null || value === undefined) return null
    const asNumber = Number(value)
    return Number.isFinite(asNumber) ? asNumber : NaN
  }

  const day = numeric(parts.birthDay)
  const month = numeric(parts.birthMonth)
  const year = numeric(parts.birthYear)

  const has = (value: null | number | undefined): value is number =>
    value !== null && value !== undefined

  // Nothing at all is valid: the whole field is optional.
  if (!has(day) && !has(month) && !has(year)) return null

  if (has(year)) {
    if (!Number.isInteger(year)) return 'Year of birth must be a whole number.'
    if (year < EARLIEST_BIRTH_YEAR) {
      return `Year of birth must be ${EARLIEST_BIRTH_YEAR} or later.`
    }
    if (year > now.getUTCFullYear()) {
      return 'Year of birth cannot be in the future.'
    }
  }

  if (has(month)) {
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      return 'Month of birth must be between 1 and 12.'
    }
  }

  if (has(day)) {
    // Before the range check, so the message names the missing month.
    if (!has(month)) {
      return 'A day of birth needs a month as well: a day on its own has no meaning.'
    }

    if (!Number.isInteger(day) || day < 1 || day > daysInMonth(month, year)) {
      return `Day of birth must be between 1 and ${daysInMonth(month, year)} for that month.`
    }
  }

  // Only a full date can be in the future; `Date.UTC`, so the server's zone
  // never changes the answer.
  if (has(year) && has(month) && has(day)) {
    if (Date.UTC(year, month - 1, day) > now.getTime()) {
      return 'That date of birth is in the future.'
    }
  }

  return null
}

/** How far behind UTC the last zone to reach a day is: UTC-12. */
const LAST_ZONE_OFFSET_MS = 12 * 60 * 60 * 1000

/**
 * Returns the `AgeStatus` of a self-declared birthdate, an assertion and never
 * verification. A missing part is taken as late as the known parts allow (the
 * month's last day, else 31 December), so it can delay adulthood but never
 * grant it early.
 */
export const getAgeStatus = (
  parts: BirthdateParts,
  ageOfMajority: number,
  now: Date = new Date(),
): AgeStatus => {
  // Coerced before arithmetic: a numeric string would concatenate
  // (`'1985' + 18`) and every account would read as a minor.
  const numeric = (value: null | number | undefined): null | number => {
    if (value === null || value === undefined) return null
    const asNumber = Number(value)
    return Number.isFinite(asNumber) ? asNumber : null
  }

  const day = numeric(parts.birthDay)
  const month = numeric(parts.birthMonth)
  const year = numeric(parts.birthYear)

  if (year === null || year === undefined) return 'unknown'

  // A threshold of 0 switches the restriction off; the rounding below would
  // call a year-only birthdate in the current year a minor.
  if (ageOfMajority <= 0) return 'adult'

  const effectiveMonth = month ?? 12
  const effectiveDay = day ?? daysInMonth(effectiveMonth, year)

  // A threshold birthday (days / 365.25 drifts), counted from when the day
  // starts at UTC-12, so no member is an adult before their day anywhere.
  const thresholdBirthday =
    Date.UTC(year + ageOfMajority, effectiveMonth - 1, effectiveDay) +
    LAST_ZONE_OFFSET_MS

  // A person is 18 on their eighteenth birthday.
  return thresholdBirthday <= now.getTime() ? 'adult' : 'minor'
}

/**
 * Parses the stored form back into parts, the inverse of `formatBirthdate`:
 * `1985-03-15`, `--03-15`, `1985-03` or `1985`. Anything else, a failed
 * decryption's `null` included, is empty parts, never a throw.
 */
export const parseBirthdate = (
  value: null | string | undefined,
): BirthdateParts => {
  if (typeof value !== 'string') return {}

  const trimmed = value.trim()
  if (trimmed === '') return {}

  const yearless = /^--(\d{2})-(\d{2})$/.exec(trimmed)
  if (yearless) {
    return {
      birthDay: Number(yearless[2]),
      birthMonth: Number(yearless[1]),
      birthYear: null,
    }
  }

  const full = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(trimmed)
  if (full) {
    return {
      birthDay: full[3] === undefined ? null : Number(full[3]),
      birthMonth: full[2] === undefined ? null : Number(full[2]),
      birthYear: Number(full[1]),
    }
  }

  return {}
}

/**
 * Returns the stored and displayed form: `1985-03-15`, `--03-15` (ISO 8601's
 * date without a year), `1985-03` or `1985`; `null` for none.
 */
export const formatBirthdate = (parts: BirthdateParts): null | string => {
  const { birthDay: day, birthMonth: month, birthYear: year } = parts
  const pad = (value: number) => String(value).padStart(2, '0')

  if (year && month && day) return `${year}-${pad(month)}-${pad(day)}`
  if (month && day) return `--${pad(month)}-${pad(day)}`
  if (year && month) return `${year}-${pad(month)}`
  if (year) return String(year)
  return null
}
