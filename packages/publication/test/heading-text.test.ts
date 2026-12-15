import { describe, expect, it } from 'vitest'

import {
  createHeadingAnchors,
  getHeadingText,
} from '@pravahaone/payload-content/lib'

import { richTextToXhtml } from '../src/epub/rich-text-to-xhtml'
import { extractHeadings } from '../src/lib/headings'
import { body } from './fixtures'

const text = (value: string, format = 0) => ({
  format,
  text: value,
  type: 'text',
  version: 1,
})

/** A heading whose text is split over marks, a link and a line break. */
const mixed = {
  children: [
    text(' Chapter '),
    text('One', 1),
    {
      children: [text(': the')],
      fields: { linkType: 'custom', url: 'https://example.com' },
      type: 'link',
      version: 1,
    },
    { type: 'linebreak', version: 1 },
    text(' Start ', 2),
  ],
  direction: null,
  format: '',
  indent: 0,
  tag: 'h2',
  type: 'heading',
  version: 1,
}

describe('a heading’s text for its anchor', () => {
  it('gives the same anchor in the table of contents and the ePub', () => {
    const anchor = createHeadingAnchors()(getHeadingText(mixed))
    expect(anchor).toBe('chapter-one-the-start')
    expect(extractHeadings(body(mixed))).toEqual([
      { id: anchor, level: 2, text: 'Chapter One: the Start' },
    ])
    expect(richTextToXhtml(body(mixed))).toContain(`<h2 id="${anchor}">`)
  })
})
