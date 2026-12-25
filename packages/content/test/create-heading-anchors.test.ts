import { describe, expect, it } from 'vitest'

import {
  createHeadingAnchors,
  getHeadingText,
} from '../src/lib/create-heading-anchors'

describe('createHeadingAnchors', () => {
  it('slugifies the text, numbers a repeat, and falls back to the position', () => {
    const anchorOf = createHeadingAnchors()
    expect(anchorOf('Opening Words')).toBe('opening-words')
    expect(anchorOf('Notes')).toBe('notes')
    expect(anchorOf('Notes')).toBe('notes-2')
    expect(anchorOf('প্রথম')).toBe('প্রথম')
    expect(anchorOf('Über uns')).toBe('über-uns')
    expect(anchorOf('— … !')).toBe('heading-6')
  })
})

describe('getHeadingText', () => {
  it('joins the text under every child as written, and trims the ends', () => {
    expect(
      getHeadingText({
        children: [
          { text: ' Chapter ' },
          { text: 'One' },
          { children: [{ text: ': the' }], type: 'link' },
          { type: 'linebreak' },
          { text: ' Start ' },
        ],
      }),
    ).toBe('Chapter One: the Start')
    expect(getHeadingText({ children: [{ type: 'linebreak' }] })).toBe('')
  })
})
