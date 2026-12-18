import { Window } from 'happy-dom'
import { describe, expect, it } from 'vitest'

import type { BasePayload } from 'payload'

import {
  resolveEmailTheme,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'

import { getCodeMailKind } from '../src/auth/auth-mail'
import { AuthEmail, type AuthEmailKind } from '../src/email/auth-email'
import { resolveEmailLocale } from '../src/email/email-locale'
import { getProfileEmailMessages } from '../src/email/get-profile-email-messages'

const payloadWithLocales = (codes: string[], defaultLocale = codes[0]!) =>
  ({
    config: { localization: { defaultLocale, localeCodes: codes } },
  }) as unknown as BasePayload

describe('the locale a message is written in', () => {
  const payload = payloadWithLocales(['en', 'es', 'hi'])
  const url =
    'https://site.example/api/auth/verify-email?token=t&callbackURL=https%3A%2F%2Fsite.example%2Fes%2Faccount'

  it('is the account preference when it is still a site locale', () => {
    expect(resolveEmailLocale(payload, { preferred: 'hi', url })).toBe('hi')
  })

  it('is the page the person was on when there is no preference', () => {
    expect(resolveEmailLocale(payload, { preferred: null, url })).toBe('es')
    expect(resolveEmailLocale(payload, { url })).toBe('es')
  })

  it('ignores a preference or page the site no longer serves', () => {
    expect(resolveEmailLocale(payload, { preferred: 'fr', url })).toBe('es')
    expect(
      resolveEmailLocale(payload, {
        url: 'https://site.example/verify?callbackURL=%2Ffr%2Faccount',
      }),
    ).toBe('en')
  })

  it('is the default when nothing else is known', () => {
    expect(resolveEmailLocale(payload, {})).toBe('en')
    expect(resolveEmailLocale(payload, { url: 'not a url' })).toBe('en')
  })
})

const LOCALES = ['en', 'es']
const KINDS = Object.keys(
  getProfileEmailMessages('en').messages,
) as AuthEmailKind[]
const context = (locale: string): EmailContext => ({
  site: {
    locale,
    name: 'Example Organization',
    url: 'https://site.example',
  },
  theme: resolveEmailTheme(),
})
const url = 'https://site.example/en/account/confirm?token=abc.def'
const email = 'reader@example.org'
const values = {
  closed: 'December 1, 2026',
  date: '2026-12-19',
  days: '7',
  email,
  name: 'Ravi',
  next: 'new@example.org',
  other: 'other@example.org',
  previous: 'old@example.org',
  requester: 's•••@example.org',
  type: 'spouse',
  until: 'December 31, 2026',
}
const CODE_KINDS: readonly AuthEmailKind[] = [
  'signInCode',
  'verifyCode',
  'resetCode',
  'secondFactorCode',
]
const render = (kind: AuthEmailKind, locale = 'en') =>
  renderEmail(
    <AuthEmail
      code={CODE_KINDS.includes(kind) ? '482913' : undefined}
      context={context(locale)}
      email={email}
      kind={kind}
      url={url}
      values={values}
    />,
  )

describe('every account message', () => {
  // Every mail in every locale, one render after another: past Vitest's
  // five seconds when the suites run side by side.
  it(
    'fills every placeholder in every locale',
    { timeout: 30_000 },
    async () => {
      for (const locale of LOCALES) {
        for (const kind of KINDS) {
          const { html, text } = await render(kind, locale)
          expect(text, `${kind} ${locale}`).not.toMatch(/\{\w+\}/)
          expect(html, `${kind} ${locale}`).toMatch(
            new RegExp(`<html[^>]+lang="${locale}"`),
          )
          expect(text, `${kind} ${locale}`).toContain('Example Organization')
        }
      }
    },
  )

  it('carries its link as a button and as text, or no link at all', async () => {
    for (const kind of KINDS) {
      const copy = getProfileEmailMessages('en').messages[kind]
      const { html, text } = await render(kind)
      if ('button' in copy) {
        // The button's href, the text link's href, and the text link's label.
        expect(html.split(url).length - 1, kind).toBe(3)
        expect(text, kind).toContain(url)
      } else {
        expect(html, kind).not.toContain(url)
      }
    }
  })

  it('prints a code where the message is about one', async () => {
    for (const kind of KINDS) {
      const { text } = await render(kind)
      if (CODE_KINDS.includes(kind)) expect(text, kind).toContain('482913')
      else expect(text, kind).not.toContain('482913')
    }
  })

  it('words an emailed code by what it was sent for', async () => {
    expect(getCodeMailKind('sign-in')).toBe('signInCode')
    expect(getCodeMailKind('email-verification')).toBe('verifyCode')
    expect(getCodeMailKind('change-email')).toBe('verifyCode')
    expect(getCodeMailKind('forget-password')).toBe('resetCode')
    expect((await render('resetCode')).text).toMatch(/new password/)
    expect((await render('verifyCode')).text).toMatch(/confirm this email/)
  })

  it('never calls a security notice ignorable', async () => {
    const { text } = await render('revertEmail')
    expect(text).toContain('old@example.org')
    expect(text).toContain('new@example.org')
    expect(text).not.toMatch(/ignore it/)
    const signup = await render('verifySignup')
    expect(signup.text).toMatch(/ignore it/)
  })

  it('has every string in every locale it ships', () => {
    const keys = (value: unknown, prefix = ''): string[] =>
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? Object.entries(value).flatMap(([k, v]) => keys(v, `${prefix}${k}.`))
        : [prefix.slice(0, -1)]
    const reference = keys(getProfileEmailMessages('en')).sort()
    for (const locale of LOCALES.slice(1)) {
      expect(keys(getProfileEmailMessages(locale)).sort()).toEqual(reference)
      expect(getProfileEmailMessages(locale)).not.toEqual(
        getProfileEmailMessages('en'),
      )
    }
    expect(getProfileEmailMessages('xx')).toEqual(getProfileEmailMessages('en'))
  })
})

describe('a message whose link is long', () => {
  // A verification token is several hundred characters with nowhere to break.
  const long = `https://site.example/api/auth/verify-email?token=${'x'.repeat(400)}`

  it('lets the printed link break, so the card keeps its width', async () => {
    const { html } = await renderEmail(
      <AuthEmail
        context={context('en')}
        email={email}
        kind="verifySignup"
        url={long}
        values={values}
      />,
    )
    const window = new Window()
    window.document.write(html)
    const printed = [...window.document.querySelectorAll('a')].find(
      (anchor) => anchor.textContent === long,
    )
    expect(printed).toBeDefined()
    const breaks: string[] = []
    for (
      let node: Element | null = printed as unknown as Element;
      node;
      node = node.parentElement
    ) {
      breaks.push(node.getAttribute('style') ?? '')
    }
    expect(breaks.join(';')).toMatch(/overflow-wrap:\s*anywhere/)
    await window.happyDOM.close()
  })
})
