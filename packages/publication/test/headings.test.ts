import { describe, expect, it } from 'vitest'

import { extractHeadings } from '../src/lib/headings'
import { body, heading, paragraph } from './fixtures'

describe('extractHeadings', () => {
  it('derives each heading’s anchor from its text, numbering a repeat', () => {
    expect(
      extractHeadings(
        body(
          heading('h2', 'Opening Words'),
          paragraph(),
          heading('h3', 'Notes'),
          heading('h3', 'Notes'),
        ),
      ),
    ).toEqual([
      { id: 'opening-words', level: 2, text: 'Opening Words' },
      { id: 'notes', level: 3, text: 'Notes' },
      { id: 'notes-2', level: 3, text: 'Notes' },
    ])
  })

  it('gives the same anchors to the same body however often it is saved', () => {
    const value = body(heading('h2', 'Before'), heading('h2', 'After'))
    expect(extractHeadings(value)).toEqual(
      extractHeadings(JSON.parse(JSON.stringify(value))),
    )
  })

  it('falls back to the heading’s position where the text slugifies to nothing', () => {
    expect(
      extractHeadings(body(heading('h2', 'প্রথম'), heading('h2', 'Two'))),
    ).toEqual([
      { id: 'heading-1', level: 2, text: 'প্রথম' },
      { id: 'two', level: 2, text: 'Two' },
    ])
  })

  it('lists no heading without text', () => {
    expect(extractHeadings(body(heading('h4', '   ')))).toEqual([])
  })
})
