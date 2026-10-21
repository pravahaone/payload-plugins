import { describe, expect, it } from 'vitest'

import { extractPlainText } from '../src/search/extract-plain-text'

const text = (value: string, format = 0) => ({
  detail: 0,
  format,
  mode: 'normal',
  style: '',
  text: value,
  type: 'text',
  version: 1,
})

const paragraph = (...children: unknown[]) => ({
  children,
  direction: 'ltr',
  format: '',
  indent: 0,
  type: 'paragraph',
  version: 1,
})

const editor = (...children: unknown[]) => ({
  root: {
    children,
    direction: 'ltr',
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})

describe('the text a search indexes', () => {
  it('reads a sentence split by formatting as the reader sees it', () => {
    expect(
      extractPlainText(
        editor(paragraph(text('The '), text('Larkmoor', 1), text(' Hall'))),
      ),
    ).toBe('The Larkmoor Hall')
  })

  it('finds rich text wherever a block hangs it, and inside a block in rich text', () => {
    const layout = [
      {
        blockType: 'content',
        columns: [{ richText: editor(paragraph(text('First column'))) }],
      },
      {
        blockType: 'callout',
        heading: 'A plain string field',
        body: editor(paragraph(text('Before the block.')), {
          fields: {
            blockType: 'banner',
            content: editor(paragraph(text('Inside the banner'))),
          },
          format: '',
          type: 'block',
          version: 2,
        }),
      },
    ]
    expect(extractPlainText(layout)).toBe(
      'First column Before the block. Inside the banner',
    )
  })

  it('separates paragraphs and leaves out a link’s address', () => {
    expect(
      extractPlainText(
        editor(
          paragraph(text('One.')),
          paragraph({
            children: [text('the schedule')],
            fields: { linkType: 'custom', url: 'https://example.org/schedule' },
            type: 'link',
            version: 3,
          }),
        ),
      ),
    ).toBe('One. the schedule')
  })

  it('stops at twenty thousand characters and never throws on a shape it does not know', () => {
    const long = editor(paragraph(text('word '.repeat(10_000))))
    expect(extractPlainText([long, long])).toHaveLength(20_000)
    expect(extractPlainText(null)).toBe('')
    expect(extractPlainText('a plain string')).toBe('')
    expect(extractPlainText({ root: 'not an editor' })).toBe('')
  })
})
