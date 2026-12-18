import { beforeAll, describe, expect, it } from 'vitest'

import { buildSignUpPath, getAuthViewPaths } from '../src/lib'
import { resolveProfileOptions, type ProfileOptions } from '../src/options'

type SignIn = NonNullable<ProfileOptions['signIn']>
type Settings = NonNullable<Parameters<typeof resolveProfileOptions>[0]>

const GOOGLE = { google: { clientId: 'id', clientSecret: 'secret' } }
const APPLE = { apple: { clientId: 'id', clientSecret: 'secret' } }

const KEYS = ['password', 'emailLink', 'emailCode', 'passkey'] as const

/** Every setting of the four options: sixteen. */
const EVERY: SignIn[] = Array.from({ length: 16 }, (_, bits) =>
  Object.fromEntries(KEYS.map((key, at) => [key, Boolean(bits & (1 << at))])),
)

/** Whether a site set up so is refused, and if so with which words. */
const refusal = (options: Settings): string | undefined => {
  try {
    resolveProfileOptions(options)
    return undefined
  } catch (error) {
    return (error as Error).message
  }
}

describe('the ways in a site turns on', () => {
  it('are all on unless the site says otherwise', () => {
    expect(resolveProfileOptions().signIn).toEqual({
      emailCode: true,
      emailLink: true,
      passkey: true,
      password: true,
    })
    expect(
      resolveProfileOptions({ signIn: { passkey: false } }).signIn,
    ).toEqual({
      emailCode: true,
      emailLink: true,
      passkey: false,
      password: true,
    })
  })

  it('refuse a site nobody could join: no password, no emailed link and no Google', () => {
    const words =
      'signIn: nobody could join; turn on `signIn.password` or `signIn.emailLink`, or give `social.google`'
    // A passkey alone: adding one needs an account first.
    expect(
      refusal({
        signIn: { emailCode: false, emailLink: false, password: false },
      }),
    ).toBe(words)
    // Apple alone: Apple never makes an account.
    expect(
      refusal({
        signIn: { emailCode: false, emailLink: false, password: false },
        social: APPLE,
      }),
    ).toBe(words)
    // The emailed code signs in and never signs up.
    expect(refusal({ signIn: { emailLink: false, password: false } })).toBe(
      words,
    )
  })

  it('refuse a site with no password and neither the emailed link nor the code, Google or not', () => {
    expect(
      refusal({
        signIn: { emailCode: false, emailLink: false, password: false },
        social: GOOGLE,
      }),
    ).toBe(
      'signIn: with `signIn.password` off, turn on `signIn.emailLink` or `signIn.emailCode`; an account needs a way in through its address',
    )
  })

  it('let every other setting start', () => {
    const refused = EVERY.filter(
      (signIn) => refusal({ signIn, social: GOOGLE }) !== undefined,
    )
    expect(refused).toEqual(
      EVERY.filter(
        ({ emailCode, emailLink, password }) =>
          !password && !emailLink && !emailCode,
      ),
    )
    expect(
      refusal({ signIn: { emailCode: false, passkey: false } }),
    ).toBeUndefined()
    expect(
      refusal({ signIn: { emailCode: false, password: false } }),
    ).toBeUndefined()
  })
})

describe('the Better Auth options of a site', () => {
  let build: typeof import('../src/auth/better-auth.config')

  // The whole configuration is slow to import the first time.
  beforeAll(async () => {
    build = await import('../src/auth/better-auth.config')
  }, 60_000)

  const ids = (plugins: unknown): string[] =>
    (plugins as { id: string }[]).map(({ id }) => id)

  const PASSKEY_DOORS = [
    '/passkey/generate-authenticate-options',
    '/passkey/generate-register-options',
    '/passkey/verify-authentication',
    '/passkey/verify-registration',
  ]

  it('carry each way in only while it is on', () => {
    for (const signIn of EVERY) {
      if (refusal({ signIn, social: GOOGLE }) !== undefined) continue
      const live = build.buildBetterAuthLiveOptions(
        resolveProfileOptions({ signIn, social: GOOGLE }),
      )
      const where = JSON.stringify(signIn)
      expect(live.emailAndPassword.enabled, where).toBe(signIn.password)
      expect(
        live.disabledPaths.includes('/request-password-reset'),
        where,
      ).toBe(!signIn.password)
      expect(ids(live.plugins).includes('magic-link'), where).toBe(
        signIn.emailLink,
      )
      expect(ids(live.plugins).includes('email-otp'), where).toBe(
        signIn.emailCode,
      )
      // The passkey plugin stays for its table; its doors close.
      expect(ids(live.plugins).includes('passkey'), where).toBe(true)
      expect(
        PASSKEY_DOORS.every((path) => live.disabledPaths.includes(path)),
        where,
      ).toBe(!signIn.passkey)
    }
  })

  it('derive one schema whatever is on: every plugin, as with all four ways', () => {
    const all = build.buildBetterAuthSchemaOptions()
    for (const signIn of EVERY) {
      if (refusal({ signIn, social: GOOGLE }) !== undefined) continue
      const schema = build.buildBetterAuthSchemaOptions(
        resolveProfileOptions({ signIn, social: GOOGLE }),
      )
      expect(ids(schema.plugins)).toEqual(ids(all.plugins))
      expect(schema.emailAndPassword.enabled).toBe(true)
    }
  })
})

describe('the sign-in screens of a site', () => {
  it('are every one while all four ways are on', () => {
    expect(getAuthViewPaths()).toEqual(
      getAuthViewPaths(resolveProfileOptions().signIn),
    )
    expect(getAuthViewPaths()).toEqual(
      expect.arrayContaining([
        'sign-in',
        'sign-up',
        'forgot-password',
        'reset-password',
        'magic-link',
        'link-sign-up',
        'email-otp',
        'two-factor',
      ]),
    )
  })

  it('leave out the screens of a way that is off', () => {
    const paths = (signIn: SignIn) =>
      getAuthViewPaths(resolveProfileOptions({ signIn }).signIn)

    expect(paths({ emailLink: false })).not.toContain('magic-link')
    expect(paths({ emailLink: false })).not.toContain('link-sign-up')
    expect(paths({ emailLink: false })).toContain('email-otp')
    expect(paths({ emailCode: false })).not.toContain('email-otp')
    expect(paths({ emailCode: false })).toContain('magic-link')
    // The library sends the password's screens to sign-in; none is lost.
    expect(paths({ password: false })).toEqual(getAuthViewPaths())
    expect(paths({ passkey: false })).toEqual(getAuthViewPaths())
  })

  it('send a person who joins to the sign-up by emailed link where passwords are off', () => {
    const to = (signIn: SignIn) =>
      buildSignUpPath(
        'en',
        '/en/account',
        resolveProfileOptions({ signIn }).signIn,
      )

    expect(buildSignUpPath('en')).toBe('/en/login/sign-up')
    expect(to({})).toBe('/en/login/sign-up?redirectTo=%2Fen%2Faccount')
    expect(to({ password: false })).toBe(
      '/en/login/link-sign-up?redirectTo=%2Fen%2Faccount',
    )
    // No form of its own to join by: the sign-in screen, by Google.
    expect(
      buildSignUpPath('en', undefined, { emailLink: false, password: false }),
    ).toBe('/en/login/sign-up')
  })
})
