/**
 * A date a visitor types in their own language: "March 15, 1985", "15 mars
 * 1985", "१५ मार्च १९८५". The month is spelled out, so day and month cannot
 * swap; order, punctuation and digits are the language's own, and month names
 * are `Intl`'s, so what a formatter shows as an example reads back.
 */

// The zero of each digit block a supported locale may write a date in:
// Devanagari, Bengali, Tamil, Telugu.
const DIGIT_ZEROS = [0x0966, 0x09e6, 0x0be6, 0x0c66]

const toAsciiDigits = (text: string): string =>
  text.replace(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0) ?? 0
    const zero = DIGIT_ZEROS.find((start) => code >= start && code <= start + 9)
    return zero === undefined ? digit : String(code - zero)
  })

const fold = (text: string): string =>
  text.normalize('NFC').toLocaleLowerCase().replace(/\.$/, '')

/**
 * Returns each month's names in a locale, folded: the long and short forms, as
 * they stand alone and as they stand inside a date (some languages inflect).
 */
const monthNames = (locale: string): string[][] => {
  const forms = (['long', 'short'] as const).flatMap((month) => [
    new Intl.DateTimeFormat(locale, { month, timeZone: 'UTC' }),
    new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month,
      timeZone: 'UTC',
    }),
  ])

  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(2001, index, 15))
    const names = forms.map((form) =>
      fold(
        form.formatToParts(date).find((part) => part.type === 'month')?.value ??
          '',
      ),
    )
    return [...new Set(names)].filter(Boolean)
  })
}

/**
 * Returns the date typed, at local midnight, or null when the text is not one
 * whole date: a day, a month by name and a four-digit year. Range is the
 * caller's business.
 */
export const parseTypedDate = (text: string, locale: string): Date | null => {
  const typed = toAsciiDigits(text)
  const numbers = typed.match(/\d+/g) ?? []
  if (numbers.length !== 2) return null

  const year = numbers.find((number) => number.length === 4)
  const day = numbers.find((number) => number !== year)
  if (!year || !day || day.length > 2) return null

  // What is left once the numbers go: the month, and whatever the language
  // puts around it ("de", a comma).
  const words = fold(typed.replace(/\d+/g, ' '))
    .split(/[\s,.]+/u)
    .filter(Boolean)

  const month = monthNames(locale).findIndex((names) =>
    names.some((name) => words.includes(name)),
  )
  if (month === -1) return null

  const date = new Date(Number(year), month, Number(day))
  // `Date` rolls February 31 into March; a date that moved was not one.
  return date.getMonth() === month && date.getDate() === Number(day)
    ? date
    : null
}
