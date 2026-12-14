import { describe, expect, it } from 'vitest'

import type { BasePayload, SanitizedConfig } from 'payload'

import {
  authDictionaries,
  authErrorWording,
  errorLanguage,
} from '../src/auth/error-language'
import { resolveProfileOptions } from '../src/options'

describe("Better Auth's error dictionaries", () => {
  it("are Better Auth's own", () => {
    const dictionaries = authDictionaries({})
    expect(dictionaries.es?.INVALID_EMAIL_OR_PASSWORD).toBeTruthy()
    expect(dictionaries.de?.INVALID_EMAIL_OR_PASSWORD).toBeTruthy()
    expect(dictionaries.ta).toBeUndefined()
  })

  it("take the app's over Better Auth's, and a language it lacks", () => {
    const dictionaries = authDictionaries({
      es: { INVALID_EMAIL_OR_PASSWORD: 'Datos incorrectos' },
      ta: { INVALID_EMAIL_OR_PASSWORD: 'தவறான விவரங்கள்' },
    })
    expect(dictionaries.es?.INVALID_EMAIL_OR_PASSWORD).toBe('Datos incorrectos')
    expect(dictionaries.es?.USER_NOT_FOUND).toBeTruthy()
    expect(dictionaries.ta).toEqual({
      INVALID_EMAIL_OR_PASSWORD: 'தவறான விவரங்கள்',
    })
  })
})

describe('the password refusals', () => {
  it('state the rule in English and Spanish, under the app’s own', () => {
    const dictionaries = authDictionaries({
      es: { PASSWORD_TOO_SHORT: 'Demasiado corta' },
    })
    expect(dictionaries.en?.PASSWORD_TOO_SHORT).toContain('15')
    expect(dictionaries.en?.PASSWORD_COMPROMISED).toContain('common')
    expect(dictionaries.es?.PASSWORD_COMPROMISED).toContain('común')
    expect(dictionaries.es?.PASSWORD_TOO_SHORT).toBe('Demasiado corta')
  })

  it('ask to try again when the password could not be checked, not for another password', () => {
    const dictionaries = authDictionaries({})
    const english = dictionaries.en?.PASSWORD_CHECK_UNAVAILABLE
    const spanish = dictionaries.es?.PASSWORD_CHECK_UNAVAILABLE
    expect(english).toContain('try again')
    expect(spanish).toContain('inténtelo de nuevo')
    expect(english).not.toMatch(/different|another|other/i)
    expect(spanish).not.toMatch(/otra|distinta|diferente/i)
  })
})

describe('a refusal a plugin hook words itself', () => {
  const config = {
    cookiePrefix: 'payload',
    i18n: { fallbackLanguage: 'en', supportedLanguages: { en: {}, es: {} } },
  } as unknown as SanitizedConfig
  const word = authErrorWording({
    getPayload: () => ({ config }) as BasePayload,
    options: resolveProfileOptions({
      auth: {
        translations: { es: { PASSWORD_COMPROMISED: 'Otra, por favor' } },
      },
    }),
  })

  it('is in the page’s language, with the app’s own words first', () => {
    const spanish = new Headers({ 'content-language': 'es' })
    expect(word('PASSWORD_COMPROMISED', spanish)).toBe('Otra, por favor')
    expect(word('PASSWORD_CHECK_UNAVAILABLE', spanish)).toContain(
      'inténtelo de nuevo',
    )
  })

  it('is in English where the language has no words for it, or no request names one', () => {
    const german = new Headers({ 'content-language': 'de' })
    expect(word('PASSWORD_CHECK_UNAVAILABLE', german)).toContain('try again')
    expect(word('PASSWORD_CHECK_UNAVAILABLE', undefined)).toContain('try again')
    expect(word('NOT_A_CODE', german)).toBe('NOT_A_CODE')
  })
})

describe('the language a refusal is worded in', () => {
  // An admin panel in English and Spanish.
  const config = {
    cookiePrefix: 'payload',
    i18n: { fallbackLanguage: 'en', supportedLanguages: { en: {}, es: {} } },
  } as unknown as SanitizedConfig
  const dictionaries = authDictionaries({ ta: { USER_NOT_FOUND: 'இல்லை' } })
  const languageOf = (headers: Record<string, string>) =>
    errorLanguage(config, new Headers(headers), dictionaries)

  it('is the page’s, over the admin panel’s cookie', () => {
    expect(
      languageOf({ 'content-language': 'es', cookie: 'payload-lng=en' }),
    ).toBe('es')
  })

  it('is the page’s in a language the admin panel does not offer', () => {
    expect(
      languageOf({ 'accept-language': 'de', 'content-language': 'de' }),
    ).toBe('de')
    expect(languageOf({ 'content-language': 'de-AT' })).toBe('de')
    expect(languageOf({ 'content-language': 'ta' })).toBe('ta')
  })

  it('is Payload’s where the request names no page, or one no dictionary has', () => {
    expect(languageOf({ cookie: 'payload-lng=es' })).toBe('es')
    expect(languageOf({ 'accept-language': 'de' })).toBe('en')
    expect(
      languageOf({ 'content-language': 'xx', cookie: 'payload-lng=es' }),
    ).toBe('es')
  })
})
