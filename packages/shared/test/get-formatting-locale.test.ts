import { describe, expect, it } from 'vitest'

import { formatDateTime, getFormattingLocale, getSiteCountry } from '../src'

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
    expect(getFormattingLocale('en')).toBe('en')
    expect(getFormattingLocale('es', null)).toBe('es')
    expect(getFormattingLocale('es', '')).toBe('es')
  })

  it('is the language in the site’s country', () => {
    expect(getFormattingLocale('en', 'GB')).toBe('en-GB')
    expect(getFormattingLocale('es', 'US')).toBe('es-US')
  })

  it('is the language alone where the site’s country is not a two-letter code', () => {
    const payload = { config: { admin: { custom: { country: 'USA' } } } }
    expect(getSiteCountry(payload)).toBeUndefined()
    expect(getFormattingLocale('en', getSiteCountry(payload))).toBe('en')
  })

  it('keeps a region the language names itself', () => {
    expect(getFormattingLocale('pt-BR', 'US')).toBe('pt-BR')
  })

  it('writes the day in the country’s order and the amount in its form', () => {
    const zone = 'America/Chicago'
    expect(
      plain(formatDateTime(evening, getFormattingLocale('en'), zone)),
    ).toBe('December 10, 2026 at 7:00 PM CST')
    expect(
      plain(formatDateTime(evening, getFormattingLocale('en', 'GB'), zone)),
    ).toBe('10 December 2026 at 19:00 GMT-6')
    expect(amount(getFormattingLocale('en'))).toBe('$1,234.50')
    expect(amount(getFormattingLocale('es', 'US'))).toBe('$1,234.50')
    expect(amount(getFormattingLocale('es'))).toBe('1234,50 US$')
  })
})

describe('the site’s country', () => {
  it('is read from the config, and absent where it is unset', () => {
    expect(
      getSiteCountry({ config: { admin: { custom: { country: 'GB' } } } }),
    ).toBe('GB')
    expect(getSiteCountry({ config: { admin: {} } })).toBeUndefined()
    expect(getSiteCountry({ config: {} })).toBeUndefined()
  })
})
