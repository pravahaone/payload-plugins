import { describe, expect, it } from 'vitest'

import { IS_BOLD } from '@payloadcms/richtext-lexical/lexical'

import {
  getEmailMessages,
  resolveEmailTheme,
  renderEmail,
} from '@pravahaone/payload-messaging/email'

import { NewsletterIssue } from '../src/email/newsletter-issue'

const LOCALES = ['en', 'es']

/** A body with a heading and a paragraph, enough to see the template lay it out. */
const BODY = {
  root: {
    children: [
      {
        children: [
          {
            format: IS_BOLD,
            text: 'From the Organization, this month',
            type: 'text',
          },
        ],
        tag: 'h2',
        type: 'heading',
      },
      {
        children: [{ text: 'Nested one', type: 'text' }],
        type: 'paragraph',
      },
    ],
  },
}

/** The issue template over the sample body. */
const SampleNewsletterIssue = ({
  email = 'reader@example.org',
  locale = 'en',
}: {
  email?: string
  locale?: string
}) => (
  <NewsletterIssue
    body={BODY}
    browserUrl={`https://example.org/${locale}/posts/september-issue`}
    byline="By the editors · 16 September 2026"
    context={{
      site: {
        locale,
        name: 'Example Organization',
        url: 'https://example.org',
      },
      theme: resolveEmailTheme(),
    }}
    email={email}
    heading="The September issue"
    image={{
      alt: 'Lamps at the evening service',
      height: 800,
      src: 'https://example.org/api/media/file/lamps-1600x800.jpg',
      width: 1600,
    }}
    postalAddress={['Example Organization', '1 River Road', 'Anytown']}
    preferencesUrl={`https://example.org/${locale}/account/newsletter`}
    preview="What happened in September, and what is coming"
    unsubscribeUrl="https://example.org/api/users/unsubscribe?token=abc"
  />
)

/**
 * An issue is the site's masthead, the body, and a footer with the way out.
 * The footer is checked in every locale: it is the one part of an issue a
 * reader who cannot follow the body must still be able to read.
 */
describe('a newsletter issue', () => {
  it('carries the masthead, the heading, the byline, the body and the preview', async () => {
    const { html, text } = await renderEmail(<SampleNewsletterIssue />)
    expect(html).toContain('Example Organization')
    expect(html).toContain('The September issue')
    expect(html).toContain('By the editors')
    expect(html).toContain('What happened in September, and what is coming')
    expect(html).toContain('From the Organization, this month')
    expect(text).toContain('THE SEPTEMBER ISSUE')
    expect(text).toContain('Nested one')
  })

  it('links to the issue on the web and sizes the feature image to the card', async () => {
    const { html, text } = await renderEmail(<SampleNewsletterIssue />)
    expect(html).toContain(
      'href="https://example.org/en/posts/september-issue"',
    )
    expect(text).toContain('https://example.org/en/posts/september-issue')
    expect(html).toMatch(
      /<img[^>]+alt="Lamps at the evening service"[^>]+width="536"/,
    )
    expect(html).toMatch(/height="268"/)
  })

  it('links the heading to the page and ends with a button to read it there', async () => {
    const { html, text } = await renderEmail(<SampleNewsletterIssue />)
    expect(html).toMatch(
      /<h1[^>]*><a[^>]+href="https:\/\/example.org\/en\/posts\/september-issue"[^>]*>The September issue<\/a>/,
    )
    const button = html.slice(0, html.indexOf('Read on Example Organization'))
    expect(button.slice(button.lastIndexOf('href='))).toMatch(
      /^href="https:\/\/example.org\/en\/posts\/september-issue"/,
    )
    expect(text).toContain('Read on Example Organization')
  })

  it('prints the sender’s postal address in the footer', async () => {
    const { html, text } = await renderEmail(<SampleNewsletterIssue />)
    expect(html).toContain('Example Organization, 1 River Road, Anytown')
    expect(text).toContain('1 River Road, Anytown')
  })

  it('is table-laid and self-contained, as a mail client needs', async () => {
    const { html } = await renderEmail(<SampleNewsletterIssue />)
    expect(html).toContain('<table')
    expect(html).not.toMatch(/<link[^>]+rel=["']stylesheet/)
    expect(html).not.toContain('<script')
  })

  it('prints the unsubscribe link in both parts, in the reader’s language', async () => {
    for (const locale of LOCALES) {
      const { html, text } = await renderEmail(
        <SampleNewsletterIssue email="reader@example.org" locale={locale} />,
      )
      const strings = getEmailMessages(locale).newsletter
      expect(html).toMatch(new RegExp(`<html[^>]+lang="${locale}"`))
      expect(html).toContain(strings.unsubscribe)
      expect(html).toContain(strings.preferences)
      expect(html).toContain(strings.browser)
      expect(html).toContain('reader@example.org')
      expect(html).not.toMatch(/\{(email|site)\}/)
      expect(text).toContain(
        'https://example.org/api/users/unsubscribe?token=abc',
      )
      expect(text).toContain(`https://example.org/${locale}/account/newsletter`)
    }
  })
})
