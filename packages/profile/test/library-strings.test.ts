import { describe, expect, it } from 'vitest'

import {
  getLibraryStrings,
  hasLibraryPack,
  LIBRARY_LOCALE_PACKS,
} from '../src/lib'
import { resolveProfileOptions } from '../src/options'

const everyWay = resolveProfileOptions().signIn

describe("the sign-in library's translations", () => {
  it('cover German, Spanish, French and Portuguese, in any region', () => {
    expect([...LIBRARY_LOCALE_PACKS]).toEqual([
      'de-DE',
      'es-ES',
      'fr-FR',
      'pt-BR',
    ])
    for (const locale of ['de', 'es', 'es-MX', 'fr-CA', 'pt', 'pt-PT']) {
      expect(hasLibraryPack(locale), locale).toBe(true)
    }
  })

  it('cover no other language; English is the library’s own', () => {
    for (const locale of ['hi', 'bn', 'ar', 'ja', 'en', 'en-GB']) {
      expect(hasLibraryPack(locale), locale).toBe(false)
    }
  })
})

describe("the library's strings the screens show", () => {
  it('are its core strings and those of each way in that is on, with ICU arguments', () => {
    const { core, plugins } = getLibraryStrings(everyWay) as {
      core: { auth: Record<string, string>; errors: object; settings: object }
      plugins: Record<string, Record<string, string>>
    }

    expect(core.auth.email).toBe('Email')
    expect(core.auth.continueWith).toBe('Continue with {provider}')
    expect(Object.keys(core).sort()).toEqual(['auth', 'errors', 'settings'])
    expect(Object.keys(plugins).sort()).toEqual([
      'emailOtp',
      'lastLoginMethod',
      'magicLink',
      'passkey',
      'twoFactor',
    ])
    expect(plugins.magicLink?.sendMagicLink).toBe('Send Magic Link')
    expect(JSON.stringify({ core, plugins })).not.toContain('{{')
  })

  it('leave out the strings of a way that is off; the second step is on every site', () => {
    const groups = (signIn: Parameters<typeof resolveProfileOptions>[0]) =>
      Object.keys(
        getLibraryStrings(resolveProfileOptions(signIn).signIn).plugins,
      ).sort()

    expect(groups({ signIn: { emailLink: false } })).toEqual([
      'emailOtp',
      'lastLoginMethod',
      'passkey',
      'twoFactor',
    ])
    expect(groups({ signIn: { emailCode: false, passkey: false } })).toEqual([
      'lastLoginMethod',
      'magicLink',
      'twoFactor',
    ])
  })
})
