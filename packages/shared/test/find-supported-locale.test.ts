import { describe, expect, it } from 'vitest'

import { findSupportedLocale } from '../src'

const SUPPORTED = ['de', 'en', 'en-GB', 'es', 'pt-BR', 'zh', 'zh-tw'] as const

describe('the language an outside service is asked for', () => {
  it.each([
    ["the page's, which the service has", 'es', 'en', 'es'],
    ["the page's, for its region", 'en-GB', 'de', 'en-GB'],
    ["the page's, whatever the case of its code", 'zh-TW', 'en', 'zh-tw'],
    ["the page's, without a region it lacks", 'es-MX', 'en', 'es'],
    ["the default one, for a page's it lacks", 'hi', 'de', 'de'],
    ['the default one, without a region it lacks', 'hi', 'de-AT', 'de'],
    ['the default one, for a region of no language it has', 'pt', 'en', 'en'],
    ['none, for two it lacks', 'hi', 'bn', undefined],
  ])('is %s', (_, locale, defaultLocale, expected) => {
    expect(findSupportedLocale(SUPPORTED, locale, defaultLocale)).toBe(expected)
  })
})
