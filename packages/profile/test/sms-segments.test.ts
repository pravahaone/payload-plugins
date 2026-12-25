import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

import { countSmsSegments } from '@pravahaone/payload-messaging/server'

import { buildSmsBody, type SmsKind } from '../src/sms/build-sms-body'

/**
 * Every code message fits one billed segment in every language, with the
 * six-digit code the sign-in and phone verification send: a character
 * outside GSM-7 (an accent, a typographic apostrophe, any Indic script)
 * holds the message to 70, and a second segment doubles its price.
 */
const KINDS: SmsKind[] = ['secondFactorCode', 'verifyPhone']

/** Every language the package ships its texts in. */
const LOCALES = readdirSync(new URL('../messages/sms', import.meta.url)).map(
  (file) => file.replace(/\.json$/, ''),
)

describe('code messages', () => {
  it('ships its texts in English and Spanish', () => {
    expect(LOCALES.sort()).toEqual(['en', 'es'])
  })

  for (const locale of LOCALES) {
    for (const kind of KINDS) {
      it(`${locale} ${kind} is one segment`, () => {
        // The longest life a code may have (`sms.codeExpiresIn`).
        const body = buildSmsBody(locale, kind, { code: '123456', minutes: 60 })
        expect(body).toContain('123456')
        expect(countSmsSegments(body), body).toMatchObject({ segments: 1 })
      })
    }
  }
})

describe('the text that verifies a phone number', () => {
  it('names how long its code stays valid, in whole minutes', () => {
    const say = (locale: string, minutes: number) =>
      buildSmsBody(locale, 'verifyPhone', { code: '123456', minutes })
    expect(say('en', 5)).toBe(
      'Your verification code is 123456. It expires in 5 minutes. If you did not request it, ignore this message.',
    )
    expect(say('en', 1)).toContain('It expires in 1 minute.')
    expect(say('es', 5)).toBe(
      'Tu código de verificación es 123456. Caduca en 5 minutos.',
    )
    expect(say('es', 1)).toContain('Caduca en 1 minuto.')
  })
})

describe("an app's own code messages", () => {
  it('word a language the plugin does not ship, English where a key is missing', () => {
    const app = {
      sms: { de: { profile: { verifyPhone: 'Ihr Code lautet {code}.' } } },
    }
    expect(buildSmsBody('de', 'verifyPhone', { code: '123456' }, app)).toBe(
      'Ihr Code lautet 123456.',
    )
    expect(
      buildSmsBody('de', 'secondFactorCode', { code: '123456' }, app),
    ).toBe(buildSmsBody('en', 'secondFactorCode', { code: '123456' }))
  })
})
