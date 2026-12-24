import { describe, expect, it } from 'vitest'

import { getProfileEmailMessages } from '../src/email/get-profile-email-messages'
import { getProfileMessages, type ProfileMessages } from '../src/messages'

const authUIOf = async (locale: string) =>
  ((await getProfileMessages(locale)) as ProfileMessages).profile.authUI

describe("the account screens' strings", () => {
  it('are the module’s own wording in the languages it ships', async () => {
    expect((await authUIOf('en')).core.auth.signIn).toBe('Sign in')
    expect((await authUIOf('es')).core.auth.signIn).toBe('Iniciar sesión')
    expect((await authUIOf('en-GB')).core.auth.signIn).toBe('Sign in')
  })

  it('are left to the library in another language, where English reads for the rest', async () => {
    const de = (await getProfileMessages('de')) as ProfileMessages
    expect(de.profile).not.toHaveProperty('authUI')
    expect(de.profile.emails.title).toBe(
      ((await getProfileMessages('en')) as ProfileMessages).profile.emails
        .title,
    )
  })
})

describe('the removal of an authenticator app', () => {
  it.each([
    [
      'en',
      'When you sign in with your password, you will still need your passkey.',
    ],
    [
      'es',
      'Cuando inicies sesión con tu contraseña, seguirás necesitando tu llave de acceso.',
    ],
  ])(
    'is told in the same words on the page and by email, in %s',
    async (locale, words) => {
      const { profile } = (await getProfileMessages(locale)) as ProfileMessages
      const { authenticatorAppRemoved } =
        getProfileEmailMessages(locale).messages
      expect(profile.security.twoFactor.turnOff).toHaveProperty(
        'appRemoved',
        expect.stringMatching(new RegExp(`\\. ${words}$`)),
      )
      expect(authenticatorAppRemoved.body[0]).toMatch(
        new RegExp(`\\. ${words}$`),
      )
    },
  )
})
