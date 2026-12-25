import { describe, expect, it } from 'vitest'

import { findOutlineProblems } from '../src/lib/find-outline-problems'

const heading = (level: number, text: string) => ({
  children: text ? [{ text, type: 'text' }] : [],
  tag: `h${level}`,
  type: 'heading',
})
const text = (...children: object[]) => ({ root: { children, type: 'root' } })

describe('findOutlineProblems', () => {
  it('finds nothing in an outline that goes down one level at a time', () => {
    expect(
      findOutlineProblems({
        content: text(
          heading(2, 'Hours'),
          heading(3, 'Summer'),
          heading(4, 'June'),
          heading(2, 'Fees'),
        ),
        title: 'A visit',
      }),
    ).toEqual([])
    expect(findOutlineProblems({ content: null })).toEqual([])
  })

  it('finds a skipped level, a heading with no text and a level too low', () => {
    expect(
      findOutlineProblems({
        content: text(
          heading(3, 'Hours'),
          heading(2, 'Fees'),
          heading(3, ' '),
          heading(4, 'Groups'),
          heading(5, 'Schools'),
        ),
      }),
    ).toEqual([
      { level: 3, missing: 2, problem: 'skipped', text: 'Hours' },
      { level: 3, problem: 'empty', text: '' },
      { level: 4, missing: 3, problem: 'skipped', text: 'Groups' },
      { level: 5, problem: 'level', text: 'Schools' },
    ])
  })

  it('reads a page’s hero and its blocks as one text', () => {
    expect(
      findOutlineProblems({
        hero: { richText: text(heading(1, 'Visit us')) },
        layout: [
          { columns: [{ richText: text(heading(2, 'Hours')) }] },
          { richText: text(heading(3, 'Summer')) },
          { richText: text(heading(2, 'Fees'), heading(4, 'Groups')) },
        ],
      }),
    ).toEqual([{ level: 4, missing: 3, problem: 'skipped', text: 'Groups' }])
  })

  it('reads a heading without the words of its footnote', () => {
    const footnote = {
      fields: { blockType: 'footnote', note: text(heading(4, 'A source')) },
      type: 'inlineBlock',
    }
    expect(
      findOutlineProblems({
        content: text(
          {
            ...heading(2, 'Hours'),
            children: [{ text: 'Hours', type: 'text' }, footnote],
          },
          { ...heading(3, ''), children: [footnote] },
        ),
      }),
    ).toEqual([{ level: 3, problem: 'empty', text: '' }])
  })
})
