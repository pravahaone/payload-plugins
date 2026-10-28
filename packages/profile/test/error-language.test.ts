import { describe, expect, it } from 'vitest'

import { authDictionaries } from '../src/auth/error-language'

describe("Better Auth's error dictionaries", () => {
  it("are Better Auth's own, under Payload's codes too", () => {
    const dictionaries = authDictionaries({})
    expect(dictionaries.es?.INVALID_EMAIL_OR_PASSWORD).toBeTruthy()
    expect(dictionaries['bn-IN']).toBe(dictionaries.bn)
    expect(dictionaries['bn-BD']).toBe(dictionaries.bn)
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
