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

/** A text node an editor marked as another language. */
const marked = (value: string, lang = 'fr', format = 0) => ({
  ...text(value, format),
  $: { lang },
})

describe('a run of rich text marked with a language of its own', () => {
  it('is left as it is, in a sentence sent whole with an empty place for it', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.toUpperCase()
    }
    const source = paragraph(
      text('She said '),
      marked('bonjour'),
      text(' to everyone.'),
    )
    const result = await translateLexicalDoc(source, {}, translate)

    // The marked word's marker goes, its words do not.
    expect(asked).toEqual(['⟦0⟧She said ⟦1⟧⟦2⟧ to everyone.'])
    expect(texts(result)).toEqual(['SHE SAID ', 'bonjour', ' TO EVERYONE.'])
    const kept = (result as ReturnType<typeof paragraph>).root.children[0]!
      .children[1]
    expect(kept).toMatchObject({ $: { lang: 'fr' } })
  })

  it('goes with its sentence where it is inside a link, bold, or beside a second marked word', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.toUpperCase()
    }
    const result = await translateLexicalDoc(
      paragraph(
        text('Read '),
        {
          type: 'link',
          children: [text('the '), marked('Petit Prince', 'fr', 1)],
          fields: { url: '/b' },
        },
        text(' and say '),
        marked('merci'),
        text('.'),
      ),
      {},
      translate,
    )
    expect(asked).toEqual(['⟦0⟧Read ⟦1⟧the ⟦2⟧⟦3⟧ and say ⟦4⟧⟦5⟧.'])
    expect(texts(result)).toEqual([
      'READ ',
      'THE ',
      'Petit Prince',
      ' AND SAY ',
      'merci',
      '.',
    ])
  })

  it('sends the one piece beside it with its marker too, so the piece is read as part of a sentence', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.replace('is one word.', 'est un mot.')
    }
    const result = await translateLexicalDoc(
      paragraph(marked('Bonjour'), text(' is one word.')),
      {},
      translate,
    )
    expect(asked).toEqual(['⟦0⟧⟦1⟧ is one word.'])
    expect(texts(result)).toEqual(['Bonjour', ' est un mot.'])
  })

  it('sends nothing for a run of marked words and spaces alone', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.toUpperCase()
    }
    const result = await translateLexicalDoc(
      paragraph(text(' '), marked('bonne'), text(' '), marked('nuit')),
      {},
      translate,
    )
    expect(asked).toEqual([])
    expect(texts(result)).toEqual([' ', 'bonne', ' ', 'nuit'])
  })

  it('keeps the spaces an editor marked with the word, and takes spaces in its place for none', async () => {
    const translate = async (value: string) =>
      // The provider puts a space of its own between the two markers.
      value.replace('⟦1⟧ ⟦2⟧', '⟦1⟧  ⟦2⟧').replace('to all.', 'à tous.')
    const result = await translateLexicalDoc(
      paragraph(text('She said'), marked(' bonjour'), text(' to all.')),
      {},
      translate,
    )
    expect(texts(result)).toEqual(['She said', ' bonjour', ' à tous.'])
  })

  it('translates the other pieces one by one where the provider put words in its place, and loses none', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      // The words of the first piece come back in the marked word's place.
      return value.includes('⟦') ? '⟦0⟧⟦1⟧Elle a dit ⟦2⟧ à tous.' : `[${value}]`
    }
    const result = await translateLexicalDoc(
      paragraph(text('She said '), marked('bonjour'), text(' to everyone.')),
      {},
      translate,
    )
    expect(asked).toEqual([
      '⟦0⟧She said ⟦1⟧⟦2⟧ to everyone.',
      'She said',
      'to everyone.',
    ])
    expect(texts(result)).toEqual(['[She said] ', 'bonjour', ' [to everyone.]'])
  })

  it('translates the other pieces one by one where its marker does not come back', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.includes('⟦') ? '⟦0⟧Elle a dit ⟦2⟧ à tous.' : `[${value}]`
    }
    const result = await translateLexicalDoc(
      paragraph(text('She said '), marked('bonjour'), text(' to everyone.')),
      {},
      translate,
    )
    expect(asked).toEqual([
      '⟦0⟧She said ⟦1⟧⟦2⟧ to everyone.',
      'She said',
      'to everyone.',
    ])
    expect(texts(result)).toEqual(['[She said] ', 'bonjour', ' [to everyone.]'])
  })

  it('stays where it stands in the tree, wherever the translation moved its place', async () => {
    const translate = async () => '⟦1⟧⟦0⟧Elle a dit ⟦2⟧ à tous.'
    const result = await translateLexicalDoc(
      paragraph(text('She said '), marked('bonjour'), text(' to everyone.')),
      {},
      translate,
    )
    expect(texts(result)).toEqual(['Elle a dit ', 'bonjour', ' à tous.'])
  })

  it('is kept whatever language its mark names, the one translated into among them', async () => {
    const translate = async (value: string) => value.toUpperCase()
    const result = await translateLexicalDoc(
      paragraph(text('He said '), marked('buenos días', 'es'), text(' twice.')),
      {},
      translate,
    )
    expect(texts(result)).toEqual(['HE SAID ', 'buenos días', ' TWICE.'])
  })

  it('is translated like any text where the mark names no language, or is another text state', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.toUpperCase()
    }
    const result = await translateLexicalDoc(
      {
        root: {
          type: 'root',
          children: [
            { type: 'paragraph', children: [marked('unmarked', '')] },
            {
              type: 'paragraph',
              children: [{ ...text('colored'), $: { color: 'red' } }],
            },
          ],
        },
      },
      {},
      translate,
    )
    expect(asked).toEqual(['unmarked', 'colored'])
    expect(texts(result)).toEqual(['UNMARKED', 'COLORED'])
  })

  it('sends a sentence with a footnote in it whole, and the note as a text of its own', async () => {
    const asked: string[] = []
    const translate = async (value: string) => {
      asked.push(value)
      return value.toUpperCase()
    }
    const footnote = {
      fields: {
        blockType: 'footnote',
        id: 'n',
        note: paragraph(text('A source.')),
      },
      type: 'inlineBlock',
    }
    const result = await translateLexicalDoc(
      paragraph(text('The claim'), footnote, text(' goes on.')),
      { footnote: { note: { kind: 'richText' } } },
      translate,
    )
    expect(asked).toEqual(['⟦0⟧The claim⟦1⟧ goes on.', 'A source.'])
    // The reference keeps its place in the sentence.
    expect(result).toMatchObject({
      root: {
        children: [
          {
            children: [
              { text: 'THE CLAIM' },
              { fields: { note: paragraph(text('A SOURCE.')) } },
              { text: ' GOES ON.' },
            ],
          },
        ],
      },
    })
  })
})
