/**
 * Translates a Lexical document tree: its text, sentence by sentence, and
 * any embedded block (a node of type `block`) through the caller's
 * per-block schema: a block field that is itself rich text recurses as a
 * nested document, a group or array through the same generic walk
 * `resolve.ts` uses for ordinary fields.
 *
 * The text of one element (a paragraph, a heading, a list item) is
 * translated as runs: the text nodes that follow one another, a link's
 * among them, until something that is not text (a line break, an inline
 * block, inline code, which is left as it is) ends the run. A run of several pieces is sent as one text with a
 * marker before each piece, so the provider translates the sentence, not
 * its fragments, and each piece takes back the words its marker came back
 * with; a translation that lost or doubled a marker is dropped and the
 * pieces are translated one by one, as a run of one always is. The pieces
 * stay where they stand in the tree, whatever order the markers came back
 * in, and each keeps its own leading and trailing spaces, which is what
 * keeps a bold word apart from its neighbors.
 *
 * Whole-document and one-way, source to a fresh translated tree: it is
 * called only when the target locale's field is empty, or on a refresh
 * that replaces it, so there is nothing to merge with. Rich text is
 * translated at field granularity because that is how Payload stores it:
 * one document per locale.
 */
import { runMarker, splitRun } from './markers'
import type { FieldSchema } from './schema'

// Loose shape - Lexical's actual node union is large and vendor-owned;
// we only care about the handful of properties every node type carries.
type LexicalNode = {
  type?: string
  text?: string
  children?: LexicalNode[]
  fields?: Record<string, unknown>
  [key: string]: unknown
}

type LexicalDoc = { root?: LexicalNode; [key: string]: unknown }

type Translate = (text: string) => Promise<string>

// blockType -> that embedded block's own top-level translatable fields.
type BlocksSchema = Record<string, Record<string, FieldSchema>>

/** Nodes that carry nothing on their own: the empty paragraph a new field holds, and the breaks inside text. */
const BARE = new Set(['linebreak', 'paragraph', 'root', 'tab', 'text'])

function hasContent(node: LexicalNode | undefined): boolean {
  if (!node || typeof node !== 'object') return false
  if (typeof node.text === 'string' && node.text.trim()) return true
  if (!BARE.has(node.type ?? '')) return true
  return Array.isArray(node.children) && node.children.some(hasContent)
}

/**
 * Whether a Lexical document holds anything: text, or any node other than
 * an empty paragraph, such as an image, an embed or a block. Used both to
 * decide a source field is worth translating, and that a target-locale
 * field is empty (Payload's empty value is one blank paragraph), so a
 * translation a person built from blocks is never written over.
 */
export function lexicalHasContent(doc: unknown): boolean {
  if (!doc || typeof doc !== 'object') return false
  return hasContent((doc as LexicalDoc).root)
}

/**
 * A value translated whole, with no existing value to merge against: the
 * fields of a block a fresh rich-text document embeds, or a container
 * stored once per locale that the target locale has none of. Every leaf
 * the schema names is translated outright. `freshRows` drops the row ids
 * of arrays and blocks on the way, as Payload's own copy-to-locale does:
 * a row copied into another locale is a new row to a relational database,
 * and one carrying the source row's id is refused.
 */
export async function translateValue(
  schema: FieldSchema,
  value: unknown,
  translate: Translate,
  freshRows = false,
): Promise<unknown> {
  switch (schema.kind) {
    case 'text':
      return typeof value === 'string' && value.trim()
        ? await translate(value)
        : value

    case 'richText':
      return value
        ? await translateLexicalDoc(value, schema.blocks ?? {}, translate)
        : value

    case 'group': {
      if (!value || typeof value !== 'object') return value
      const out: Record<string, unknown> = {
        ...(value as Record<string, unknown>),
      }
      for (const [key, sub] of Object.entries(schema.fields)) {
        out[key] = await translateValue(sub, out[key], translate, freshRows)
      }
      return out
    }

    case 'array': {
      if (!Array.isArray(value)) return value
      return Promise.all(
        value.map(async (item: Record<string, unknown>) => {
          const out = freshRow(item, freshRows)
          for (const [key, sub] of Object.entries(schema.fields)) {
            out[key] = await translateValue(sub, out[key], translate, freshRows)
          }
          return out
        }),
      )
    }

    case 'blocks': {
      if (!Array.isArray(value)) return value
      return Promise.all(
        value.map(async (item: Record<string, unknown>) => {
          const blockType = item.blockType as string | undefined
          const blockSchema = blockType ? schema.blocks[blockType] : undefined
          const out = freshRow(item, freshRows)
          if (!blockSchema) return out
          for (const [key, sub] of Object.entries(blockSchema)) {
            out[key] = await translateValue(sub, out[key], translate, freshRows)
          }
          return out
        }),
      )
    }

    default:
      return value
  }
}

/**
 * Returns a copy of a row for another locale, without the source row's id
 * where `fresh`, since the rows are then the target locale's own.
 */
const freshRow = (
  item: Record<string, unknown>,
  fresh: boolean,
): Record<string, unknown> => {
  if (!fresh) return { ...item }
  const { id: _id, ...rest } = item
  return rest
}

/** Elements whose words belong to the sentence around them: links. */
const INLINE_ELEMENTS = new Set(['autolink', 'link'])

type TextNode = LexicalNode & { text: string }

/** Lexical's format bit for inline code. */
const IS_CODE = 16

const isCode = (node: LexicalNode): boolean =>
  node.type === 'text' &&
  typeof node.format === 'number' &&
  (node.format & IS_CODE) !== 0

const hasWords = (node: TextNode): boolean => node.text.trim().length > 0

/** Returns a piece's own spaces before and after its words. */
const edges = (text: string): { lead: string; trail: string } => {
  const lead = /^\s*/.exec(text)![0]
  const trail = /\s*$/.exec(text.slice(lead.length))![0]
  return { lead, trail }
}

/** Translates a piece's words, keeping the spaces a provider may trim. */
const keepingEdges = async (
  text: string,
  translate: Translate,
): Promise<string> => {
  const { lead, trail } = edges(text)
  return lead + (await translate(text.trim())) + trail
}

/**
 * Translates a run of text nodes in place: whole where the markers come
 * back, piece by piece where they do not.
 */
async function translateRun(
  run: TextNode[],
  translate: Translate,
): Promise<void> {
  const pieces = run.filter(hasWords)
  if (pieces.length === 0) return
  if (pieces.length === 1) {
    pieces[0]!.text = await keepingEdges(pieces[0]!.text, translate)
    return
  }
  const joined = run
    .map((node) =>
      hasWords(node) ? runMarker(pieces.indexOf(node)) + node.text : node.text,
    )
    .join('')
  const translated = splitRun(await translate(joined), pieces.length)
  if (translated) {
    pieces.forEach((node, index) => {
      const { lead, trail } = edges(node.text)
      node.text = lead + translated[index]!.trim() + trail
    })
    return
  }
  await Promise.all(
    pieces.map(async (node) => {
      node.text = await keepingEdges(node.text, translate)
    }),
  )
}

/** Translates an element and everything under it in place. */
async function translateElement(
  node: LexicalNode,
  blocksSchema: BlocksSchema,
  translate: Translate,
): Promise<void> {
  if (!node || typeof node !== 'object') return

  if (
    (node.type === 'block' || node.type === 'inlineBlock') &&
    node.fields &&
    typeof node.fields === 'object'
  ) {
    const blockFields = node.fields as Record<string, unknown>
    const blockType = blockFields.blockType as string | undefined
    const blockSchema = blockType ? blocksSchema[blockType] : undefined

    if (blockSchema) {
      const translatedFields = { ...blockFields }
      for (const [key, sub] of Object.entries(blockSchema)) {
        translatedFields[key] = await translateValue(
          sub,
          blockFields[key],
          translate,
        )
      }
      node.fields = translatedFields
    }
  }

  if (!Array.isArray(node.children)) return

  const runs: TextNode[][] = [[]]
  const others: LexicalNode[] = []
  const gather = (children: LexicalNode[]) => {
    for (const child of children) {
      if (!child || typeof child !== 'object') continue
      if (isCode(child)) {
        // Inline code is left as it is, and ends the run.
        runs.push([])
      } else if (child.type === 'text' && typeof child.text === 'string') {
        runs.at(-1)!.push(child as TextNode)
      } else if (
        INLINE_ELEMENTS.has(child.type ?? '') &&
        Array.isArray(child.children)
      ) {
        gather(child.children)
      } else {
        runs.push([])
        others.push(child)
      }
    }
  }
  gather(node.children)

  await Promise.all([
    ...runs.map((run) => translateRun(run, translate)),
    ...others.map((child) => translateElement(child, blocksSchema, translate)),
  ])
}

/**
 * Returns a translated copy of a Lexical document: its text a run at a time,
 * and each embedded block (`block` or `inlineBlock`) through
 * `blocksSchema`, a block's rich text as a document of its own. It builds
 * a new tree from the source and merges with nothing.
 *
 * A run is the text nodes of one element, a link's among them, up to
 * anything that is not text (a line break, an inline block, inline code,
 * which is left as it is). A run of several pieces is sent as one text with
 * a marker before each piece, so the provider translates the sentence;
 * where a marker comes back lost or doubled, the pieces are translated one
 * by one. Each piece stays where it stands in the tree and keeps its own
 * leading and trailing spaces, which keep a bold word apart from the next.
 */
export async function translateLexicalDoc(
  doc: unknown,
  blocksSchema: BlocksSchema,
  translate: Translate,
): Promise<unknown> {
  if (!doc || typeof doc !== 'object' || !(doc as LexicalDoc).root) return doc
  const translated = structuredClone(doc) as LexicalDoc
  await translateElement(
    translated.root as LexicalNode,
    blocksSchema,
    translate,
  )
  return translated
}
