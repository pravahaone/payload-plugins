import { describe, expect, it } from 'vitest'

import {
  emailTheme,
  renderEmail,
  RichText,
  unrenderedBlockTypes,
} from '@pravahaone/payload-messaging/email'

import { contentEmailBlocks } from '../src/email/blocks'

const site = { locale: 'en', name: 'Site', url: 'https://site.example' }
const theme = emailTheme()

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
    expect(unrenderedBlockTypes(body, contentEmailBlocks)).toEqual([])
    expect(unrenderedBlockTypes(body)).toEqual(['banner', 'code', 'mediaBlock'])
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
