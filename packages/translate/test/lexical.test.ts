import { describe, expect, it } from 'vitest'

import { translateLexicalDoc } from '../src/lexical'

/** A Lexical document of one paragraph with the given children. */
const paragraph = (...children: Record<string, unknown>[]) => ({
  root: { type: 'root', children: [{ type: 'paragraph', children }] },
})

const text = (value: string, format = 0) => ({
  type: 'text',
  format,
  text: value,
})

/** The paragraph's text nodes, as they came back, links' among them. */
const texts = (doc: unknown): string[] => {
  const out: string[] = []
  const walk = (node: Record<string, unknown>) => {
    if (node.type === 'text') out.push(node.text as string)
    for (const child of (node.children as Record<string, unknown>[]) ?? [])
      walk(child)
  }
  walk((doc as { root: Record<string, unknown> }).root)
  return out
}

describe('rich text, translated a sentence at a time', () => {
  it('sends a formatted sentence whole, with a marker before each piece, and gives each piece its words back where it stands', async () => {
    const asked: string[] = []
    // The translation moves the bold piece last; the tree keeps its order.
    const translate = async (value: string) => {
      asked.push(value)
      return '⟦0⟧Visitez ⟦2⟧aujourd’hui ⟦1⟧notre page de dons'
    }
    const source = paragraph(
      text('Visit our '),
      text('donation page', 1),
      text(' today'),
    )
    const result = await translateLexicalDoc(source, {}, translate)

    expect(asked).toEqual(['⟦0⟧Visit our ⟦1⟧donation page⟦2⟧ today'])
    // Each piece keeps its own spaces, and the bold piece its format.
    expect(texts(result)).toEqual([
      'Visitez ',
      'notre page de dons',
      ' aujourd’hui',
    ])
    const bold = (result as ReturnType<typeof paragraph>).root.children[0]!
      .children[1]
    expect(bold).toMatchObject({ format: 1 })
    // The source is left as it was.
    expect(texts(source)).toEqual(['Visit our ', 'donation page', ' today'])
  })

  it('takes a link’s words into the sentence around it, and ends a run at a line break', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.toUpperCase()
    }
    const source = paragraph(
      text('Read '),
      { type: 'link', children: [text('the report')], fields: { url: '/r' } },
      text(' now.'),
      { type: 'linebreak' },
      text('Thanks.'),
    )
    const result = await translateLexicalDoc(source, {}, translate)
    expect(asked).toEqual(['⟦0⟧Read ⟦1⟧the report⟦2⟧ now.', 'Thanks.'])
    expect(texts(result)).toEqual(['READ ', 'THE REPORT', ' NOW.', 'THANKS.'])
  })

  it('translates the pieces one by one when the markers do not come back whole', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      // A marker lost on the way.
      return value.includes('⟦') ? 'Visitez notre page de dons' : `[${value}]`
    }
    const result = await translateLexicalDoc(
      paragraph(text('Visit our '), text('donation page', 1)),
      {},
      translate,
    )
    expect(asked).toEqual([
      '⟦0⟧Visit our ⟦1⟧donation page',
      'Visit our',
      'donation page',
    ])
    expect(texts(result)).toEqual(['[Visit our] ', '[donation page]'])
  })

  it('refuses a translation with a marker doubled, or words before the first', async () => {
    for (const returned of [
      '⟦0⟧un ⟦0⟧deux ⟦1⟧trois',
      'avant ⟦0⟧un ⟦1⟧deux',
      '⟦0⟧un ⟦7⟧deux',
    ]) {
      const translate = async (value: string) =>
        value.includes('⟦') ? returned : `[${value}]`
      const result = await translateLexicalDoc(
        paragraph(text('one '), text('two', 1)),
        {},
        translate,
      )
      expect(texts(result)).toEqual(['[one] ', '[two]'])
    }
  })

  it('sends a piece alone as it is, and leaves a piece of spaces alone', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.toUpperCase()
    }
    const result = await translateLexicalDoc(
      paragraph(text('Hello', 1), text(' ')),
      {},
      translate,
    )
    expect(asked).toEqual(['Hello'])
    expect(texts(result)).toEqual(['HELLO', ' '])
  })

  it('keeps each piece’s spaces beside an inline block, whatever the provider trims', async () => {
    const asked: string[] = []
    const trims = async (value: string) => {
      asked.push(value)
      return value.trim().toUpperCase()
    }
    const result = await translateLexicalDoc(
      paragraph(
        text('Price is '),
        { type: 'inlineBlock', fields: { blockType: 'price' } },
        text(' today'),
      ),
      {},
      trims,
    )
    expect(asked).toEqual(['Price is', 'today'])
    expect(texts(result)).toEqual(['PRICE IS ', ' TODAY'])
  })

  it('leaves inline code as it is, and ends the run there', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.toUpperCase()
    }
    const result = await translateLexicalDoc(
      paragraph(text('Run '), text('npm install', 16), text(' first.')),
      {},
      translate,
    )
    expect(asked).toEqual(['Run', 'first.'])
    expect(texts(result)).toEqual(['RUN ', 'npm install', ' FIRST.'])
  })
})
