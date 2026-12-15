import type { ReactElement } from 'react'
import { render } from 'react-email'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AccountNotice from '../emails/account-notice'
import { EDITORIAL_THEME } from '../emails/editorial-theme'
import { SAMPLE_ISSUE } from '../emails/sample-issue'
import {
  createEmailKit,
  resolveEmailTheme,
  renderEmail,
  renderEmailTemplate,
  type EmailContext,
} from '../src/email'
import { TEXT_OPTIONS } from '../src/email/render-email'

// The real renderer, wrapped so each test can count the React renders.
vi.mock('react-email', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-email')>()
  return { ...actual, render: vi.fn(actual.render) }
})

const context: EmailContext = {
  site: {
    locale: 'en',
    name: 'Example Organization',
    url: 'https://example.org',
  },
  theme: resolveEmailTheme(EDITORIAL_THEME),
}

type Reader = { email: string; unsubscribeUrl: string }

/** An issue whose footer names its reader and carries their own links. */
const Issue = ({ email, unsubscribeUrl }: Reader) => {
  const { Heading, Layout, NewsletterFooter, RichText } =
    createEmailKit(context)
  return (
    <Layout
      footer={
        <NewsletterFooter
          email={email}
          postalAddress={['Example Organization', '1 Main St']}
          preferencesUrl="https://example.org/en/account"
          topics={[
            {
              name: 'Events & talks',
              unsubscribeUrl: `${unsubscribeUrl}&tag=1`,
            },
            { name: 'News', unsubscribeUrl: `${unsubscribeUrl}&tag=2` },
          ]}
          unsubscribeUrl={unsubscribeUrl}
        />
      }
      preview="This month at Example Organization"
    >
      <Heading>This month</Heading>
      <RichText content={SAMPLE_ISSUE} />
    </Layout>
  )
}

const unsubscribe = (token: string) =>
  `https://example.org/api/subscribers/unsubscribe?token=${token}&locale=en`

// Each value holds a character React escapes in markup.
const readers: Reader[] = [
  { email: "o'neil@example.com", unsubscribeUrl: unsubscribe('a%2Fb') },
  { email: '"first last"@example.org', unsubscribeUrl: unsubscribe('c-d') },
  { email: 'reader@example.org', unsubscribeUrl: unsubscribe('e<f>') },
]

/** Both parts as they were made before: two React renders. */
const renderTwice = async (element: ReactElement) => ({
  html: await render(element),
  text: await render(element, {
    htmlToTextOptions: TEXT_OPTIONS,
    plainText: true,
  }),
})

describe('rendering a message', () => {
  beforeEach(() => {
    vi.mocked(render).mockClear()
  })

  it('renders once for both parts', async () => {
    await renderEmail(<AccountNotice />)
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('renders a mailing once for all its recipients', async () => {
    const fill = await renderEmailTemplate(
      ['email', 'unsubscribeUrl'],
      (slot) => <Issue {...slot} />,
    )
    for (const reader of readers) fill(reader)
    expect(render).toHaveBeenCalledTimes(1)
  })

  it('makes the same parts as two renders did', async () => {
    for (const element of [
      <AccountNotice key="notice" />,
      <Issue key="issue" {...readers[0]!} />,
    ]) {
      expect(await renderEmail(element)).toEqual(await renderTwice(element))
    }
  })

  it("fills in each recipient's parts exactly as a render of their own", async () => {
    const fill = await renderEmailTemplate(
      ['email', 'unsubscribeUrl'],
      (slot) => <Issue {...slot} />,
    )
    for (const reader of readers) {
      const filled = fill(reader)
      expect(filled).toEqual(await renderTwice(<Issue {...reader} />))
    }
    const { html, text } = fill(readers[0]!)
    expect(html).toContain('o&#x27;neil@example.com')
    expect(html).toContain('token=a%2Fb&amp;locale=en&amp;tag=1')
    expect(text).toContain("o'neil@example.com")
    expect(text).toContain('token=a%2Fb&locale=en&tag=1')
  })

  it('refuses a template that changes a slot on its way to the text part', async () => {
    const { Heading, Layout } = createEmailKit(context)
    await expect(
      renderEmailTemplate(['email'], ({ email }) => (
        <Layout>
          <Heading>{email}</Heading>
        </Layout>
      )),
    ).rejects.toThrow(/changed one of the slots email/)
  })
})
