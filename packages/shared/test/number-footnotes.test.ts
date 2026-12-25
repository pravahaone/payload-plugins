import { describe, expect, it } from 'vitest'

import {
  getFootnoteIds,
  isFootnote,
  numberFootnotes,
  slugifyUnicode,
} from '../src'

const text = (value: string) => ({ text: value, type: 'text' })
const root = (...children: object[]) => ({ root: { children, type: 'root' } })
const paragraph = (...children: object[]) => ({ children, type: 'paragraph' })
const note = (words: string) => root(paragraph(text(words)))
const footnote = (words: string, id = words) => ({
  fields: { blockType: 'footnote', id, note: note(words) },
  type: 'inlineBlock',
})

/** The numbers in a value, in the order they stand. */
const numbersIn = (value: unknown): number[] =>
  JSON.stringify(value)
    .match(/"number":\d+/g)
    ?.map((match) => Number(match.slice(9))) ?? []

describe('numberFootnotes', () => {
  it('numbers the footnotes of a page in reading order, across its texts', () => {
    const page = {
      hero: { richText: root(paragraph(text('Welcome'))) },
      layout: [
        {
          columns: [
            { richText: root(paragraph(text('One'), footnote('First'))) },
            { richText: root(paragraph(text('Two'), footnote('Second'))) },
          ],
        },
        { richText: root(paragraph(footnote('Third'))) },
      ],
    }
    const { footnotes, value } = numberFootnotes(page)
    expect(footnotes).toEqual([
      { note: note('First'), number: 1 },
      { note: note('Second'), number: 2 },
      { note: note('Third'), number: 3 },
    ])
    expect(numbersIn(value)).toEqual([1, 2, 3])
    // The page itself is left as it was read.
    expect(numbersIn(page)).toEqual([])
  })

  it('keeps the numbers a page gave, and lists none of them again', () => {
    const { value } = numberFootnotes({
      a: root(footnote('First')),
      b: root(footnote('Second')),
    })
    const again = numberFootnotes(value.b)
    expect(again.footnotes).toEqual([])
    expect(numbersIn(again.value)).toEqual([2])
  })

  it('gives a pasted copy, which has the same id, a number of its own', () => {
    const { footnotes } = numberFootnotes(
      root(paragraph(footnote('Source', 'a'), footnote('Source', 'a'))),
    )
    expect(footnotes.map(({ number }) => number)).toEqual([1, 2])
  })

  it('leaves out a footnote without words, which a draft may hold', () => {
    const { footnotes, value } = numberFootnotes(
      root(
        paragraph(
          footnote('  '),
          { fields: { blockType: 'footnote' }, type: 'inlineBlock' },
          footnote('Source'),
        ),
      ),
    )
    expect(footnotes).toEqual([{ note: note('Source'), number: 1 }])
    expect(value.root.children[0]).toMatchObject({ children: [{ number: 1 }] })
  })

  it('leaves an app’s own block of the same name as it is', () => {
    const own = [
      { fields: { blockType: 'footnote', source: 'A book' } },
      { fields: { blockType: 'footnote', note: 'A plain text' } },
    ].map((node) => ({ ...node, type: 'inlineBlock' }))
    const content = root(paragraph(text('One'), ...own))
    expect(own.some(isFootnote)).toBe(false)
    expect(numberFootnotes(content)).toEqual({ footnotes: [], value: content })
  })

  it('moves a footnote out of a link, to follow it', () => {
    const { value } = numberFootnotes(
      root(
        paragraph(
          {
            children: [text('a '), footnote('Source'), text('b')],
            type: 'link',
          },
          text('.'),
        ),
      ),
    )
    expect(value.root.children[0]).toMatchObject({
      children: [
        { children: [text('a '), text('b')], type: 'link' },
        { number: 1, type: 'inlineBlock' },
        text('.'),
      ],
    })
  })

  it('leaves out the texts of a document that is linked to', () => {
    const post = { content: root(footnote('Its own')), updatedAt: '2026' }
    expect(numberFootnotes({ post }).footnotes).toEqual([])
  })

  it('gives any other value back', () => {
    expect(numberFootnotes(null)).toEqual({ footnotes: [], value: null })
  })
})

describe('getFootnoteIds', () => {
  it('gives ids no heading’s anchor can be', () => {
    for (const id of Object.values(getFootnoteIds(1))) {
      expect(slugifyUnicode(id)).not.toBe(id)
    }
  })
})
