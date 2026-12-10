import { describe, expect, it } from 'vitest'

import { formatDateTime, formattingLocale, siteCountryOf } from '../src'

const evening = '2026-12-11T01:00:00.000Z'

// ICU's spaces vary by version; what is read is the words.
const plain = (text: string) => text.replace(/\s/gu, ' ')

const amount = (locale: string) =>
  plain(
    new Intl.NumberFormat(locale, {
      currency: 'USD',
      style: 'currency',
    }).format(1234.5),
  )

describe('the formatting locale', () => {
  it('is the language alone where the site names no country', () => {
    expect(formattingLocale('en')).toBe('en')
    expect(formattingLocale('es', null)).toBe('es')
    expect(formattingLocale('es', '')).toBe('es')
  })

  it('is the language in the site’s country', () => {
    expect(formattingLocale('en', 'GB')).toBe('en-GB')
    expect(formattingLocale('es', 'US')).toBe('es-US')
  })

  it('keeps a region the language names itself', () => {
    expect(formattingLocale('pt-BR', 'US')).toBe('pt-BR')
  })

  it('writes the day in the country’s order and the amount in its form', () => {
    const zone = 'America/Chicago'
    expect(plain(formatDateTime(evening, formattingLocale('en'), zone))).toBe(
      'December 10, 2026 at 7:00 PM CST',
    )
    expect(
      plain(formatDateTime(evening, formattingLocale('en', 'GB'), zone)),
    ).toBe('10 December 2026 at 19:00 GMT-6')
    expect(amount(formattingLocale('en'))).toBe('$1,234.50')
    expect(amount(formattingLocale('es', 'US'))).toBe('$1,234.50')
    expect(amount(formattingLocale('es'))).toBe('1234,50 US$')
  })
})

describe('the site’s country', () => {
  it('is read from the config, and absent where it is unset', () => {
    expect(
      siteCountryOf({ config: { admin: { custom: { country: 'GB' } } } }),
    ).toBe('GB')
    expect(siteCountryOf({ config: { admin: {} } })).toBeUndefined()
    expect(siteCountryOf({ config: {} })).toBeUndefined()
  })
})
