/** Lexical fixtures small enough to read: a body with headings, a list and a quote. */

export const text = (value: string, format = 0) => ({
  format,
  text: value,
  type: 'text',
  version: 1,
})

export const paragraph = (...children: object[]) => ({
  children,
  direction: null,
  format: '',
  indent: 0,
  type: 'paragraph',
  version: 1,
})

export const heading = (tag: string, value: string, id?: string) => ({
  children: [text(value)],
  direction: null,
  format: '',
  ...(id ? { id } : {}),
  indent: 0,
  tag,
  type: 'heading',
  version: 1,
})

export const body = (...children: object[]) => ({
  root: {
    children,
    direction: null,
    format: '',
    indent: 0,
    type: 'root',
    version: 1,
  },
})

export const SAMPLE_BODY = body(
  heading('h2', 'Opening'),
  paragraph(text('Plain, '), text('bold', 1), text(' & <escaped>.')),
  heading('h3', 'Detail'),
  {
    children: [
      { children: [text('one')], type: 'listitem', value: 1, version: 1 },
      { children: [text('two')], type: 'listitem', value: 2, version: 1 },
    ],
    direction: null,
    format: '',
    indent: 0,
    listType: 'bullet',
    tag: 'ul',
    type: 'list',
    version: 1,
  },
  {
    children: [text('A quoted line.')],
    direction: null,
    format: '',
    indent: 0,
    type: 'quote',
    version: 1,
  },
  { type: 'horizontalrule', version: 1 },
)
