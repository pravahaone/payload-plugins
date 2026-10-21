import { describe, expect, it } from 'vitest'

import { renderRss } from '../src/lib/rss'

const channel = {
  description: 'What the site publishes.',
  language: 'en',
  link: 'https://site.example/en/posts',
  self: 'https://site.example/en/feeds/posts',
  title: 'The site: all posts',
}

describe('an RSS feed', () => {
  it('renders the channel, its self link, and each item with its date and summary', () => {
    const xml = renderRss(channel, [
      {
        date: '2026-06-01T00:00:00.000Z',
        id: 'https://site.example/en/articles/one',
        link: 'https://site.example/en/articles/one',
        summary: 'First & <foremost>.',
        title: 'One "quoted"',
      },
      { id: 'x', link: 'https://site.example/en/articles/two', title: 'Two' },
    ])
    expect(xml).toContain('<rss version="2.0"')
    expect(xml).toContain('<title>The site: all posts</title>')
    expect(xml).toContain(
      '<atom:link href="https://site.example/en/feeds/posts" rel="self" type="application/rss+xml"/>',
    )
    expect(xml).toContain('<language>en</language>')
    expect(xml).toContain(
      '<lastBuildDate>Mon, 01 Jun 2026 00:00:00 GMT</lastBuildDate>',
    )
    // Text travels as CDATA, so what a reader shows is the text as written.
    expect(xml).toContain('<title><![CDATA[One "quoted"]]></title>')
    expect(xml).toContain(
      '<description><![CDATA[First & <foremost>.]]></description>',
    )
    expect(xml).toContain('<pubDate>Mon, 01 Jun 2026 00:00:00 GMT</pubDate>')
    expect(xml).toContain(
      '<guid isPermaLink="true">https://site.example/en/articles/one</guid>',
    )
    expect(xml).toContain('<guid isPermaLink="false">x</guid>')
    expect(xml).not.toContain('<pubDate></pubDate>')
  })

  it('renders an empty channel, built now', () => {
    const xml = renderRss(channel, [])
    expect(xml).toContain('<lastBuildDate>')
    expect(xml).not.toContain('<item>')
    expect(xml).toContain('</channel>')
  })
})
