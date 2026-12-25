import { describe, expect, it } from 'vitest'

import { formatOpenGraphLocale } from '../src/server/open-graph-locale'

describe('a locale as Open Graph writes one', () => {
  it('keeps the territory a locale code names, whatever the app’s country', () => {
    expect(formatOpenGraphLocale('en-GB', 'US')).toBe('en_GB')
    expect(formatOpenGraphLocale('pt-BR')).toBe('pt_BR')
  })

  it('adds the app’s country to a bare language', () => {
    expect(formatOpenGraphLocale('en', 'US')).toBe('en_US')
    expect(formatOpenGraphLocale('es', 'US')).toBe('es_US')
    expect(formatOpenGraphLocale('en', 'GB')).toBe('en_GB')
  })

  it('is the language alone where the app has no country', () => {
    expect(formatOpenGraphLocale('en')).toBe('en')
    expect(formatOpenGraphLocale('es', null)).toBe('es')
  })

  it('is the code as written where it is no locale', () => {
    expect(formatOpenGraphLocale('not a locale', 'US')).toBe('not a locale')
  })
})
