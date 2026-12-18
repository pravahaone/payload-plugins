import { describe, expect, it } from 'vitest'

import AccountNotice from '../emails/account-notice'
import { EDITORIAL_THEME } from '../emails/editorial-theme'
import { createEmailKit, resolveEmailTheme, renderEmail } from '../src/email'
import { Badges } from '../src/email/components/badges'
import { NEUTRAL_THEME } from '../src/email/theme'

/**
 * What every rendered message must hold, checked on the preview template
 * because it uses one of everything. A template that breaks one of these
 * breaks in a mail client, not in a browser, where nobody would see it.
 */
describe('a rendered message', () => {
  const url = 'https://example.org/en/account?token=abc'

  it('is a multipart-ready pair: html and a text part carrying the links', async () => {
    const { html, text } = await renderEmail(<AccountNotice url={url} />)
    expect(html).toContain('<!DOCTYPE html')
    expect(html).toContain('<table')
    expect(html).not.toMatch(/<link[^>]+rel=["']stylesheet/)
    expect(text).toContain(url)
    // The text renderer sets headings in capitals; the copy must survive it.
    expect(text).toContain('YOUR ACCOUNT AT EXAMPLE ORGANIZATION')
    expect(text).toContain('Open your account')
  })

  it('lets a long link or word break inside the card, not widen it', async () => {
    const { html } = await renderEmail(<AccountNotice url={url} />)
    const card = html.match(/<table[^>]*class="email-card"[^>]*>/)?.[0] ?? ''
    expect(card).toMatch(/overflow-wrap:anywhere/)
  })

  it('declares the language and keeps every script the site writes in', async () => {
    const { html, text } = await renderEmail(<AccountNotice url={url} />)
    expect(html).toMatch(/<html[^>]+lang="en"/)
    expect(html).toContain('lang="hi"')
    expect(html).toContain('Mṛṇāl')
    expect(html).toContain('स्वागत')
    expect(text).toContain('Mṛṇāl')
    expect(text).toContain('स्वागत')
  })

  it("gives the body the message's language, not the renderer's English", async () => {
    const { Layout, Paragraph } = createEmailKit({
      site: { locale: 'es', name: 'Ejemplo', url: 'https://example.org' },
      theme: resolveEmailTheme(EDITORIAL_THEME),
    })
    const { html } = await renderEmail(
      <Layout>
        <Paragraph>Hola</Paragraph>
      </Layout>,
    )
    expect(html).toMatch(/<html[^>]+lang="es"/)
    expect(html).not.toMatch(/<body[^>]+lang="en"/)
  })

  it('resolves a look to values a mail client can use, serif headings over a sans body or one sans throughout', () => {
    const theme = resolveEmailTheme(EDITORIAL_THEME)
    for (const value of Object.values(theme.colors)) {
      expect(value).toMatch(/^#[0-9a-f]{6}$/)
    }
    expect(theme.fonts.display).toMatch(/^Georgia.*, serif$/)
    expect(theme.fonts.body).toMatch(/, sans-serif$/)
    expect(theme.radius).toBe(0)
    expect(theme.ruleWidth).toBe(2)
    const neutral = resolveEmailTheme()
    expect(neutral.fonts.display).toBe(neutral.fonts.body)
    expect(neutral.colors).toBe(NEUTRAL_THEME.colors)
  })

  it('paints from the palette, never from a literal', async () => {
    const { html } = await renderEmail(<AccountNotice url={url} />)
    const theme = resolveEmailTheme(EDITORIAL_THEME)
    expect(html).toContain(theme.colors.brand)
    expect(html).toContain(theme.colors['surface-sunken'])
    expect(html).not.toMatch(/#(?:1a1a1a|f6f6f6|6b6b6b)/)
  })

  it('sets the facts apart, label over value, in the text part too', async () => {
    const { html, text } = await renderEmail(<AccountNotice url={url} />)
    expect(html).toContain('>Amount<')
    expect(text).toMatch(
      /Amount\s+£25\.00\s+Sessions\s+Morning, 9:00\s+Evening, 18:00/,
    )
  })

  it('words a row of badges by their alt text in the text part, and leaves other images out', async () => {
    const badge = (alt: string, href: string) => ({
      alt,
      height: 40,
      href,
      src: `${href}.png`,
      width: 120,
    })
    const { html, text } = await renderEmail(
      <Badges
        items={[
          badge('Add to Apple Wallet', 'https://example.org/apple'),
          badge('Add to Google Wallet', 'https://example.org/google'),
        ]}
      />,
    )
    expect(html).toContain('alt="Add to Apple Wallet"')
    expect(html).toContain('height="40"')
    expect(text).toMatch(
      /Add to Apple Wallet https:\/\/example\.org\/apple\s+Add to Google Wallet https:\/\/example\.org\/google/,
    )
    const { text: notice } = await renderEmail(<AccountNotice url={url} />)
    expect(notice).not.toContain('.png')
  })

  it('states the reason for the message and that ignoring it is safe', async () => {
    const { text } = await renderEmail(<AccountNotice email="a@b.org" />)
    expect(text).toContain(
      'sent to a@b.org because it belongs to an account at Example Organization',
    )
    expect(text).toMatch(/ignore it/)
  })
})
