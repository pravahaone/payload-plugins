import { describe, expect, it } from 'vitest'

import {
  resolveEmailTheme,
  renderEmail,
  RichText,
  getUnrenderedBlockTypes,
} from '@pravahaone/payload-messaging/email'

import { contentEmailBlocks } from '../src/email/blocks'
import { CONTENT_BLOCKS } from '../src/plugin'

const site = { locale: 'en', name: 'Site', url: 'https://site.example' }
const theme = resolveEmailTheme()

const text = (value: string) => ({ format: 0, text: value, type: 'text' })
const paragraph = (value: string) => ({
  children: [text(value)],
  type: 'paragraph',
})
const block = (fields: Record<string, unknown>) => ({ fields, type: 'block' })

const body = {
  root: {
    children: [
      paragraph('Before.'),
      block({
        blockType: 'banner',
        content: {
          root: { children: [paragraph('Mind the step.')], type: 'root' },
        },
        style: 'warning',
      }),
      block({
        blockType: 'code',
        code: 'const a = 1\nconst b = 2',
        language: 'typescript',
      }),
      block({
        blockType: 'mediaBlock',
        media: {
          alt: 'The hall',
          height: 900,
          mimeType: 'image/jpeg',
          variants: {
            large: {
              height: 900,
              url: '/api/media/file/hall-1400.jpg',
              width: 1400,
            },
          },
          url: '/api/media/file/hall.jpg',
          width: 1400,
        },
      }),
      paragraph('After.'),
    ],
    type: 'root',
  },
}

describe('the content module’s mail renderers', () => {
  it('cover every block a post body allows', () => {
    expect(getUnrenderedBlockTypes(body, contentEmailBlocks)).toEqual([])
    expect(getUnrenderedBlockTypes(body)).toEqual([
      'banner',
      'code',
      'mediaBlock',
    ])
  })

  it('lay each block out inline, with the rich text inside a banner walked the same way', async () => {
    const { html, text: plain } = await renderEmail(
      <RichText
        blocks={contentEmailBlocks}
        content={body}
        site={site}
        theme={theme}
      />,
    )
    expect(html).toContain('Mind the step.')
    expect(html).toContain('border-left:4px solid #b54708')
    expect(html).toContain('const a = 1')
    expect(html).toContain('white-space:pre-wrap')
    expect(html).toContain(
      'src="https://site.example/api/media/file/hall-1400.jpg"',
    )
    expect(html).toContain('alt="The hall"')
    expect(plain).toContain('Before.')
    expect(plain).toContain('Mind the step.')
    expect(plain).toContain('After.')
  })
})

describe('the mail renderers for a post’s other blocks', () => {
  const image = (name: string) => ({
    alt: name,
    height: 600,
    mimeType: 'image/jpeg',
    url: `/api/media/file/${name}.jpg`,
    width: 1200,
  })
  const others = {
    root: {
      children: [
        block({
          attribution: 'Annual report',
          blockType: 'quote',
          text: 'Every neighbor counts.',
        }),
        block({
          blockType: 'quote',
          quote: { _status: 'draft', text: 'Not yet checked.' },
        }),
        block({
          blockType: 'gallery',
          pictures: [
            { caption: 'The garden in May', image: image('garden') },
            { image: image('pond') },
          ],
        }),
        block({
          blockType: 'videoEmbed',
          poster: image('poster'),
          title: 'Open day',
          url: 'https://www.youtube.com/watch?v=abc123',
        }),
        block({
          blockType: 'documents',
          heading: 'Reports',
          items: [
            {
              date: '2026-03-01T12:00:00.000Z',
              file: {
                filename: 'report.pdf',
                mimeType: 'application/pdf',
                url: '/api/media/file/report.pdf',
              },
              label: 'Annual report 2025',
            },
          ],
        }),
      ],
      type: 'root',
    },
  }

  it('cover the quote, gallery, video and documents blocks', () => {
    expect(getUnrenderedBlockTypes(others, contentEmailBlocks)).toEqual([])
  })

  it('lay out each one with links and images a mail client can follow', async () => {
    const { html, text: plain } = await renderEmail(
      <RichText
        blocks={contentEmailBlocks}
        content={others}
        site={site}
        theme={theme}
      />,
    )
    expect(html).toContain('Every neighbor counts.')
    expect(plain).toMatch(/^> Annual report$/m)
    expect(html).not.toContain('Not yet checked.')
    expect(html).toContain(
      'src="https://site.example/api/media/file/garden.jpg"',
    )
    expect(html).toContain('src="https://site.example/api/media/file/pond.jpg"')
    expect(plain).toContain('The garden in May')
    expect(html).toContain('href="https://www.youtube.com/watch?v=abc123"')
    expect(html).toContain(
      'src="https://site.example/api/media/file/poster.jpg"',
    )
    expect(plain).toContain('▶ Open day')
    expect(html).toContain('Reports')
    expect(html).toContain(
      'href="https://site.example/api/media/file/report.pdf"',
    )
    expect(plain).toContain('Annual report 2025')
    expect(plain).toContain('· March 1, 2026')
  })
})

describe('the mail renderer for a call to action', () => {
  it('is there, as for every block a post may hold', () => {
    const offered = CONTENT_BLOCKS.filter(({ sets }) => sets.includes('post'))
    expect(Object.keys(contentEmailBlocks).sort()).toEqual(
      offered.map(({ block: { slug } }) => slug).sort(),
    )
  })

  it('gives its text, then each link by its label at its whole address', async () => {
    const { html } = await renderEmail(
      <RichText
        blocks={contentEmailBlocks}
        content={{
          root: {
            children: [
              block({
                blockType: 'cta',
                links: [
                  {
                    link: { label: 'Give', type: 'custom', url: '/donation' },
                  },
                  {
                    link: {
                      label: 'Volunteer',
                      reference: {
                        relationTo: 'pages',
                        value: { path: 'visit/volunteer' },
                      },
                      type: 'reference',
                    },
                  },
                  // Its document is not published, so it has no address.
                  {
                    link: {
                      label: 'Hidden',
                      reference: { relationTo: 'pages', value: 7 },
                      type: 'reference',
                    },
                  },
                ],
                richText: {
                  root: { children: [paragraph('Help us.')], type: 'root' },
                },
              }),
            ],
            type: 'root',
          },
        }}
        site={site}
        theme={theme}
      />,
    )
    expect(html).toContain('Help us.')
    expect(html).toMatch(
      /href="https:\/\/site\.example\/donation"[^>]*>.*?Give/,
    )
    expect(html).toMatch(
      /href="https:\/\/site\.example\/en\/visit\/volunteer"[^>]*>.*?Volunteer/,
    )
    expect(html).not.toContain('Hidden')
  })
})
