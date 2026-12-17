import { describe, expect, it } from 'vitest'

import { buildDateTimeFormatOptions } from '../src/format-date-time'

/**
 * For a day alone (no time, so no zone name to place), the options keep the
 * locale's own date style, so a date reads as `Intl` writes it for that
 * style in that language.
 */

const at = new Date('2026-10-09T12:00:00Z')

describe('a day alone in another language', () => {
  it.each([
    ['fr', 'short'],
    ['pt-BR', 'short'],
    ['de', 'medium'],
    ['ja', 'medium'],
  ] as const)('%s %s reads as the locale writes it', (locale, dateStyle) => {
    const own = new Intl.DateTimeFormat(locale, {
      dateStyle,
      timeZone: 'UTC',
    }).format(at)
    const built = new Intl.DateTimeFormat(
      locale,
      buildDateTimeFormatOptions({ dateStyle }, 'UTC'),
    ).format(at)
    expect
      .soft(built, `${locale} ${dateStyle}: the locale's own is "${own}"`)
      .toBe(own)
  })
})
