import { describe, expect, it } from 'vitest'

import {
  resolveEmailTheme,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'

import { getJoinedWay } from '../src/auth/welcome-mail'
import {
  MAX_WELCOME_MODULE_ACTIONS,
  WelcomeEmail,
  type WelcomeEmailProps,
} from '../src/email/welcome-email'

const context = (locale: string): EmailContext => ({
  site: {
    locale,
    name: 'Example Organization',
    url: 'https://site.example',
  },
  theme: resolveEmailTheme(),
})

const email = 'reader@example.org'

const render = (
  props: Partial<Omit<WelcomeEmailProps, 'context'>> = {},
  locale = 'en',
) =>
  renderEmail(
    <WelcomeEmail
      accountUrl="https://site.example/en/account"
      checklist={{
        href: 'https://site.example/en/account#account-checklist',
        label: '3 optional steps left. Nothing here is required.',
      }}
      context={context(locale)}
      email={email}
      firstOpen={{
        href: 'https://site.example/en/account#account-emails-add',
        label: 'Add an address',
      }}
      joined="password"
      otherWays={['mail', 'google', 'apple', 'passkey', 'password']}
      privateAddress={false}
      {...props}
    />,
  )

/** The addresses a mail's buttons and links go to, in order. */
const getLinks = (html: string): string[] =>
  [...html.matchAll(/<a[^>]+href="([^"]+)"/g)]
    .map((match) => match[1]!)
    .filter((href) => href.includes('/account'))

describe('the welcome mail', () => {
  it('says how the member joined, by each way, naming the address', async () => {
    const lines = {
      apple: `You joined Example Organization with Apple, as ${email}.`,
      google: `You joined Example Organization with Google, as ${email}.`,
      link: `You joined Example Organization with the address ${email}, through a link we emailed to it.`,
      password: `You joined Example Organization with the address ${email} and a password.`,
    } as const
    for (const joined of ['apple', 'google', 'link', 'password'] as const) {
      const { text } = await render({ joined })
      expect(text).toContain(lines[joined])
    }
  })

  it('fills every placeholder in every language, for every way', async () => {
    for (const locale of ['en', 'es']) {
      for (const privateAddress of [false, true]) {
        const { html, text } = await render({ privateAddress }, locale)
        expect(text).not.toMatch(/\{\w+\}/)
        expect(html).toMatch(new RegExp(`<html[^>]+lang="${locale}"`))
      }
    }
  })

  it('lists the other ways it is given, in order', async () => {
    const { text } = await render()
    const at = (line: string) => text.indexOf(line)
    const order = [
      'You can also sign in these ways:',
      `With a link or code we email to ${email}`,
      'With Google, once you connect it',
      'With Apple, once you connect it',
      'With a passkey, once you add one',
      'With a password, once you set one',
    ].map(at)
    expect(order.every((index) => index >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)

    const none = await render({ otherWays: [] })
    expect(none.text).not.toContain('You can also sign in these ways:')
  })

  it('makes the first open step the main button, with the count as a link under it', async () => {
    const { html, text } = await render()
    expect(getLinks(html)).toEqual([
      'https://site.example/en/account#account-emails-add',
      'https://site.example/en/account#account-checklist',
    ])
    expect(text).toContain('Add an address')
    expect(text).toContain('3 optional steps left. Nothing here is required.')
    expect(text).not.toContain('Go to your account')
  })

  it('goes to the account when no step is open', async () => {
    const { html, text } = await render({ checklist: null, firstOpen: null })
    expect(getLinks(html)).toEqual(['https://site.example/en/account'])
    expect(text).toContain('Go to your account')
  })

  it('words a private address as the fact it is, where the account records it', async () => {
    const { text } = await render({ joined: 'apple', privateAddress: true })
    expect(text).toContain(
      'You chose to keep your email address private, so we know you by the private address and our mail reaches you through Apple. Signing in with Apple always brings you back.',
    )
    expect(text).toContain(`The private address is ${email}.`)
    expect(text).not.toContain('You joined Example Organization with Apple')
  })

  it('shows at most two actions of other modules, after the main button', async () => {
    const moduleActions = ['one', 'two', 'three'].map((name) => ({
      href: `https://site.example/en/account/${name}`,
      label: `Action ${name}`,
    }))
    const { html } = await render({ moduleActions })
    expect(MAX_WELCOME_MODULE_ACTIONS).toBe(2)
    expect(getLinks(html)).toEqual([
      'https://site.example/en/account#account-emails-add',
      'https://site.example/en/account#account-checklist',
      'https://site.example/en/account/one',
      'https://site.example/en/account/two',
    ])
  })
})

describe('how a member joined, read from the route that made the account', () => {
  it('reads an emailed link, and a provider from its callback or its id token', () => {
    expect(getJoinedWay({ path: '/magic-link/verify' })).toBe('link')
    expect(
      getJoinedWay({ params: { id: 'google' }, path: '/callback/:id' }),
    ).toBe('google')
    expect(
      getJoinedWay({ body: { provider: 'apple' }, path: '/sign-in/social' }),
    ).toBe('apple')
  })

  it('answers nothing for a route or a provider the mail has no words for', () => {
    expect(getJoinedWay(null)).toBeUndefined()
    expect(getJoinedWay({ path: '/sign-up/email' })).toBeUndefined()
    expect(
      getJoinedWay({ params: { id: 'other' }, path: '/callback/:id' }),
    ).toBeUndefined()
  })
})
