import { describe, expect, it } from 'vitest'

import { headingAnchors, headingText } from '../src/lib/heading-anchors'

describe('headingAnchors', () => {
  it('slugifies the text, numbers a repeat, and falls back to the position', () => {
    const anchorOf = headingAnchors()
    expect(anchorOf('Opening Words')).toBe('opening-words')
    expect(anchorOf('Notes')).toBe('notes')
    expect(anchorOf('Notes')).toBe('notes-2')
    expect(anchorOf('প্রথম')).toBe('heading-4')
  })
})

describe('headingText', () => {
  it('joins the text under every child as written, and trims the ends', () => {
    expect(
      headingText({
        children: [
          { text: ' Chapter ' },
          { text: 'One' },
          { children: [{ text: ': the' }], type: 'link' },
          { type: 'linebreak' },
          { text: ' Start ' },
        ],
      }),
    ).toBe('Chapter One: the Start')
    expect(headingText({ children: [{ type: 'linebreak' }] })).toBe('')
  })
})
