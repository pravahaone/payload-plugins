import type { ComponentProps } from 'react'
import { describe, expect, it } from 'vitest'

import { EDITORIAL_THEME } from '../emails/editorial-theme'
import { SAMPLE_ISSUE } from '../emails/sample-issue'
import {
  resolveEmailTheme,
  isRichTextValue,
  renderEmail,
  RichText,
  getUnrenderedBlockTypes,
} from '../src/email'

const site = {
  locale: 'en',
  name: 'Example Organization',
  url: 'https://example.org',
}
const theme = resolveEmailTheme(EDITORIAL_THEME)

const renderContent = (
  content: unknown,
  blocks?: ComponentProps<typeof RichText>['blocks'],
) =>
  renderEmail(
    <RichText blocks={blocks} content={content} site={site} theme={theme} />,
  )

const only = (nodes: unknown[]) => ({
  root: { children: nodes, type: 'root' },
})

/**
 * Every node the editor writes, laid out for mail. The sample body carries
 * one of each; a node the renderer does not lay out must still surface its
 * words rather than leave a gap.
 */
describe('rich text for mail', () => {
  it('marks a run with the language it was marked in', async () => {
    const { html } = await renderContent(
      only([
        {
          children: [
            { format: 0, text: 'She wrote ', type: 'text', version: 1 },
            {
              $: { lang: 'bn' },
              format: 0,
              text: 'আবার দেখা হবে',
              type: 'text',
              version: 1,
            },
          ],
          type: 'paragraph',
          version: 1,
        },
      ]),
    )
    expect(html).toContain('<span dir="auto" lang="bn">আবার দেখা হবে</span>')
    expect(html).not.toContain('<span lang="">')
  })

  it('renders every node in the sample body, styles inline, nothing by class', async () => {
    const { html, text } = await renderContent(SAMPLE_ISSUE)
    for (const fragment of [
      'From the Organization, this month',
      '<strong>bold</strong>',
      '<em>italic</em>',
      '<u>underlined</u>',
      '<s>struck</s>',
      '<sub>2</sub>',
      '<sup>2</sup>',
      'Mṛṇāl Jośī',
      'आपका स्वागत है',
      '<ol',
      '<ul',
      'Nested two',
      '☑ <span>Done',
      '☐ <span>Not yet',
      '<blockquote',
      '<hr',
      '<h2',
      '<h4',
    ]) {
      expect(html).toContain(fragment)
    }
    expect(html).toContain('<code style="')
    expect(html).not.toMatch(/class="(?!email-)/)
    expect(text).toContain('Nested one')
    expect(text).toContain('Step two')
  })

  it('makes every link absolute and resolves internal links through the routes', async () => {
    const { html, text } = await renderContent(SAMPLE_ISSUE)
    expect(html).toContain('href="https://example.org/about"')
    expect(html).toContain('href="https://example.org/en/events"')
    expect(html).toContain('href="https://example.org/en/posts/summer-fair"')
    expect(html).toContain('href="https://example.org/en/donate"')
    expect(html).not.toMatch(/href="\//)
    expect(text).toContain('https://example.org/en/posts/summer-fair')
  })

  it('links to a document at its stored path, a page under a parent included', async () => {
    const link = (relationTo: string, value: object) => ({
      children: [{ format: 0, text: relationTo, type: 'text', version: 1 }],
      fields: { doc: { relationTo, value }, linkType: 'internal' },
      type: 'link',
      version: 3,
    })
    const { html } = await renderContent(
      only([
        {
          children: [
            link('pages', { path: 'about/team', slug: 'team' }),
            link('posts', { path: 'articles/spring', slug: 'spring' }),
          ],
          type: 'paragraph',
          version: 1,
        },
      ]),
    )
    expect(html).toContain('href="https://example.org/en/about/team"')
    expect(html).toContain('href="https://example.org/en/articles/spring"')
  })

  it('links a term to its entry on the glossary page, in the email’s language', async () => {
    const term = (value: unknown) =>
      only([
        {
          children: [
            {
              children: [{ format: 0, text: 'ICMP', type: 'text', version: 1 }],
              fields: {
                doc: { relationTo: 'glossary', value },
                linkType: 'internal',
              },
              type: 'link',
              version: 3,
            },
          ],
          type: 'paragraph',
          version: 1,
        },
      ])
    const { html, text } = await renderEmail(
      <RichText
        content={term({ path: 'glossary#icmp', slug: 'icmp' })}
        site={{ ...site, locale: 'es' }}
        theme={theme}
      />,
    )
    expect(html).toContain('href="https://example.org/es/glossary#icmp"')
    expect(text).toContain('https://example.org/es/glossary#icmp')

    // An entry that is not published has no path, and leaves the word.
    const { html: unpublished } = await renderContent(
      term({ path: null, slug: 'icmp' }),
    )
    expect(unpublished).toContain('ICMP')
    expect(unpublished).not.toContain('<a ')
  })

  it('lets a module resolve internal links its own way', async () => {
    const { html } = await renderEmail(
      <RichText
        content={SAMPLE_ISSUE}
        hrefFor={({ relationTo, value }) =>
          `https://example.org/x/${relationTo}/${(value as { slug: string }).slug}`
        }
        site={site}
        theme={theme}
      />,
    )
    expect(html).toContain('href="https://example.org/x/pages/events"')
  })

  it('renders an unresolvable internal link as its text', async () => {
    const { html } = await renderContent(
      only([
        {
          children: [
            {
              children: [{ text: 'a page', type: 'text' }],
              fields: {
                doc: { relationTo: 'pages', value: 42 },
                linkType: 'internal',
              },
              type: 'link',
            },
          ],
          type: 'paragraph',
        },
      ]),
    )
    expect(html).toContain('a page')
    expect(html).not.toContain('<a ')
  })

  it('sizes an image to the card from the smallest size that covers it twice', async () => {
    const { html } = await renderContent(SAMPLE_ISSUE)
    expect(html).toContain(
      'src="https://example.org/api/media/file/hall-1400x900.jpg"',
    )
    expect(html).toContain('alt="The hall at dusk"')
    expect(html).toMatch(/width="536"/)
    expect(html).toMatch(/height="345"/)
    expect(html).toContain(
      'href="https://example.org/api/media/file/minutes.pdf"',
    )
    expect(html).toContain('minutes.pdf')
  })

  it('falls back to the original image when no size is large enough', async () => {
    const { html } = await renderContent(
      only([
        {
          type: 'upload',
          value: {
            height: 300,
            mimeType: 'image/png',
            variants: {
              small: { height: 150, url: '/small.png', width: 200 },
            },
            url: '/original.png',
            width: 400,
          },
        },
      ]),
    )
    expect(html).toContain('src="https://example.org/original.png"')
    expect(html).toMatch(/width="400"/)
  })

  it('surfaces the words of a node it cannot lay out', async () => {
    const { html } = await renderContent(SAMPLE_ISSUE)
    expect(html).toContain('Cell one Cell two')
  })

  it('leaves a block with no renderer out, and names it for the sender', async () => {
    const { html } = await renderContent(SAMPLE_ISSUE)
    expect(html).not.toContain('A block the site renders')
    expect(getUnrenderedBlockTypes(SAMPLE_ISSUE)).toEqual(['banner'])
    expect(
      getUnrenderedBlockTypes(SAMPLE_ISSUE, { banner: () => null }),
    ).toEqual([])
    expect(getUnrenderedBlockTypes(null)).toEqual([])
  })

  it('renders a block through the renderer a module supplies', async () => {
    const { html } = await renderEmail(
      <RichText
        blocks={{
          banner: (fields) => <p data-banner="">{String(fields.content)}</p>,
        }}
        content={SAMPLE_ISSUE}
        site={site}
        theme={theme}
      />,
    )
    expect(html).toContain('<p data-banner="">A block the site renders</p>')
  })

  it('paints from the palette and sets alignment from the element', async () => {
    const { html } = await renderContent(SAMPLE_ISSUE)
    expect(html).toContain(theme.colors.brand)
    expect(html).toContain('text-align:center')
    expect(html).not.toMatch(/#(?:1a1a1a|f6f6f6|6b6b6b)/)
  })

  it('drops blank paragraphs and renders nothing for a value that is not rich text', async () => {
    const { html } = await renderContent(SAMPLE_ISSUE)
    expect(html).not.toMatch(/<p[^>]*>\s*<\/p>/)
    expect(isRichTextValue(null)).toBe(false)
    expect(isRichTextValue({ root: {} })).toBe(false)
    expect(isRichTextValue(SAMPLE_ISSUE)).toBe(true)
    const { html: empty } = await renderContent('<p>not rich text</p>')
    expect(empty).not.toContain('not rich text')
  })

  it('numbers the footnotes and lists the notes at the end, over several bodies too', async () => {
    const text = (value: string) => ({ format: 0, text: value, type: 'text' })
    const body = (...children: object[]) =>
      only([{ children, type: 'paragraph' }])
    const footnote = (words: string) => ({
      fields: { blockType: 'footnote', id: words, note: body(text(words)) },
      type: 'inlineBlock',
    })
    const content = only([
      ...body(text('One'), footnote('First source'), text(' here.')).root
        .children,
      ...body(text('Two'), footnote('Second source'), text('.')).root.children,
    ])
    expect(getUnrenderedBlockTypes(content)).toEqual([])
    const { html, text: plain } = await renderContent(content)
    expect(html).toMatch(/One<\/span><sup[^>]*>\[1\]<\/sup><span> here\./)
    expect(html).toMatch(/Two<\/span><sup[^>]*>\[2\]<\/sup><span>\./)
    expect(html).toMatch(/<ol[^>]*>.*First source.*Second source.*<\/ol>/s)
    expect(plain).toContain('One[1] here.')
    expect(plain).toMatch(/1\. First source\s+2\. Second source/)
  })

  it('renders an app’s own block named footnote with the app’s renderer', async () => {
    const content = only([
      {
        children: [
          { format: 0, text: 'One', type: 'text' },
          {
            fields: { blockType: 'footnote', source: 'A book' },
            type: 'inlineBlock',
          },
        ],
        type: 'paragraph',
      },
    ])
    expect(getUnrenderedBlockTypes(content)).toEqual(['footnote'])
    const { html } = await renderContent(content, {
      footnote: ({ source }) => <em>{String(source)}</em>,
    })
    expect(html).toContain('<em>A book</em>')
    expect(html).not.toContain('<ol')
  })
})
