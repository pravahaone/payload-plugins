import { describe, expect, it } from 'vitest'

import {
  emailTheme,
  renderEmail,
  type EmailContext,
} from '@pravahaone/payload-messaging/email'

import { ConfirmSubscriptionEmail } from '../src/email/confirm-subscription'

const LOCALES = ['en', 'es', 'fr', 'hi', 'bn', 'ta', 'te']
const context = (locale: string): EmailContext => ({
  site: {
    locale,
    name: 'Example Organization',
    url: 'https://site.example',
  },
  theme: emailTheme(),
})
const url = 'https://site.example/en/newsletter/confirm?token=abc.def'
const email = 'reader@example.org'

describe('the confirmation request', () => {
  it('names the mailings and fills every placeholder in every locale', async () => {
    for (const locale of LOCALES) {
      const { html, text } = await renderEmail(
        <ConfirmSubscriptionEmail
          context={context(locale)}
          email={email}
          tags={['Monthly letter', 'Events']}
          url={url}
        />,
      )
      expect(text, locale).not.toMatch(/\{\w+\}/)
      expect(text, locale).toContain('Monthly letter')
      expect(text, locale).toContain('Events')
      expect(text, locale).toContain(email)
      expect(html, locale).toContain(`href="${url}"`)
      expect(html, locale).toContain(`lang="${locale}"`)
    }
  })

  it('lists tags in the locale’s own style', async () => {
    const { text } = await renderEmail(
      <ConfirmSubscriptionEmail
        context={context('es')}
        email={email}
        tags={['Boletín', 'Eventos']}
        url={url}
      />,
    )
    expect(text).toContain('Boletín y Eventos')
  })
})
