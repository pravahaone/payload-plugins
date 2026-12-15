import { render } from 'react-email'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Payload } from 'payload'

import { resolveEmailTheme } from '@pravahaone/payload-messaging/email'
import { buildSiteEmailContext } from '@pravahaone/payload-messaging/server'

import {
  createIssueRenderer,
  renderIssueMessage,
} from '../src/issues/get-issue-content'
import { resolveSubscriptionOptions } from '../src/options'

// The real renderer, wrapped so the test can count the React renders.
vi.mock('react-email', async (original) => {
  const actual = await original<typeof import('react-email')>()
  return { ...actual, render: vi.fn(actual.render) }
})

vi.mock('@pravahaone/payload-messaging/server', async (original) => ({
  ...(await original<typeof import('@pravahaone/payload-messaging/server')>()),
  buildSiteEmailContext: vi.fn(async (_payload: unknown, locale: string) => ({
    site: {
      locale,
      name: 'Example Organization',
      url: 'https://example.org',
    },
    theme: resolveEmailTheme(),
  })),
}))

const payload = {
  config: { serverURL: 'https://example.org' },
} as unknown as Payload

const options = resolveSubscriptionOptions({
  access: {
    manageIssueRecords: () => false,
    manageSubscribers: () => false,
    readIssues: () => false,
    removeSuppressions: () => false,
    resendIssues: () => false,
  },
})

const content = {
  body: {
    root: {
      children: [
        {
          children: [{ text: 'What happened this month.', type: 'text' }],
          type: 'paragraph',
        },
      ],
    },
  },
  html: '',
  preheader: 'This month at Example Organization',
  subject: 'The September issue',
  webUrl: 'https://example.org/en/posts/september-issue',
}

const postalAddress = ['Example Organization', '1 Main St']

const unsubscribe = (token: string) =>
  `https://example.org/api/subscribers/unsubscribe?token=${token}&locale=en`

const events = { id: 1, name: 'Events & talks' }
const news = { id: 2, name: 'News' }

// Two sets of topics among three readers; each value holds a character
// React escapes in markup.
const readers = [
  {
    email: "o'neil@example.com",
    topics: [events, news],
    unsubscribeUrl: unsubscribe('a%2Fb'),
  },
  {
    email: '"first last"@example.org',
    topics: [events, news],
    unsubscribeUrl: unsubscribe('c<d>'),
  },
  {
    email: 'reader@example.org',
    topics: [news],
    unsubscribeUrl: unsubscribe('e'),
  },
]

describe('rendering an issue for a mailing', () => {
  beforeEach(() => {
    vi.mocked(render).mockClear()
    vi.mocked(buildSiteEmailContext).mockClear()
  })

  it('renders once for each set of topics, and reads the site once for each', async () => {
    const renderFor = createIssueRenderer({ options, payload, postalAddress })
    for (const reader of readers) {
      await renderFor({ content, locale: 'en', ...reader })
    }
    expect(render).toHaveBeenCalledTimes(2)
    expect(buildSiteEmailContext).toHaveBeenCalledTimes(2)
  })

  it('gives each reader the message a render of their own gives', async () => {
    const renderFor = createIssueRenderer({ options, payload, postalAddress })
    for (const { email, topics, unsubscribeUrl } of readers) {
      const mailed = await renderFor({
        content,
        email,
        locale: 'en',
        topics,
        unsubscribeUrl,
      })
      const own = await renderIssueMessage({
        content,
        email,
        locale: 'en',
        options,
        payload,
        postalAddress,
        preferencesUrl: `https://example.org/en${options.accountPath}`,
        topics: topics.map((topic) => ({
          name: topic.name,
          unsubscribeUrl: `${unsubscribeUrl}&tag=${topic.id}`,
        })),
        unsubscribeUrl,
      })
      expect(mailed).toEqual(own)
    }
  })
})
