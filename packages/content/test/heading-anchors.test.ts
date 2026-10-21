import { describe, expect, it } from 'vitest'

import { headingAnchors } from '../src/lib/heading-anchors'

describe('headingAnchors', () => {
  it('slugifies the text, numbers a repeat, and falls back to the position', () => {
    const anchorOf = headingAnchors()
    expect(anchorOf('Opening Words')).toBe('opening-words')
    expect(anchorOf('Notes')).toBe('notes')
    expect(anchorOf('Notes')).toBe('notes-2')
    expect(anchorOf('প্রথম')).toBe('heading-4')
  })
})
