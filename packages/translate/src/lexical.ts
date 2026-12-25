import { isFootnote } from '@pravahaone/shared'

import { buildRunMarker, splitRun } from './markers'
import type { FieldSchema } from './schema'

// Lexical's node union is large; these are the properties every node type
// carries.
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

/**
 * Nodes that hold nothing on their own: the empty paragraph a new field
 * holds, and the breaks inside text.
 */
const BARE = new Set(['linebreak', 'paragraph', 'root', 'tab', 'text'])

function hasContent(node: LexicalNode | undefined): boolean {
  if (!node || typeof node !== 'object') return false
  if (typeof node.text === 'string' && node.text.trim()) return true
  if (!BARE.has(node.type ?? '')) return true
  return Array.isArray(node.children) && node.children.some(hasContent)
}

/**
 * Returns whether a Lexical document holds anything: text, or any node
 * other than an empty paragraph, such as an image or a block. Used both to
 * decide a source field is worth translating, and that a target-locale
 * field is empty (Payload's empty value is one blank paragraph), so a
 * translation a person built from blocks is never written over.
 */
export function hasLexicalContent(doc: unknown): boolean {
  if (!doc || typeof doc !== 'object') return false
  return hasContent((doc as LexicalDoc).root)
}

/**
 * Translates a value whole, with no existing value to merge with: the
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

/**
 * Returns whether an editor marked a run of text with a language of its
 * own: Payload's text state keeps it as `"$": { "lang": "<tag>" }`. Such a
 * piece is already in the language it is meant to be read in, so its words
 * are kept and never sent.
 */
const isMarkedWithLanguage = (node: LexicalNode): boolean => {
  const state = node.$
  return (
    node.type === 'text' &&
    typeof state === 'object' &&
    state !== null &&
    'lang' in state &&
    typeof state.lang === 'string' &&
    state.lang !== ''
  )
}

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
 *
 * A piece marked with a language keeps its words. It goes with the run as
 * its marker and its own spaces, an empty place, so the sentence around it
 * is translated whole. Words that come back in that place would be lost
 * when the piece's own are kept, so such a translation is not used either.
 */
async function translateRun(
  run: TextNode[],
  translate: Translate,
): Promise<void> {
  const pieces = run.filter(hasWords)
  const open = pieces.filter((node) => !isMarkedWithLanguage(node))
  if (open.length === 0) return
  if (pieces.length === 1) {
    open[0]!.text = await keepingEdges(open[0]!.text, translate)
    return
  }
  const joined = run
    .map((node) => {
      if (!hasWords(node)) return node.text
      const marker = buildRunMarker(pieces.indexOf(node))
      if (!isMarkedWithLanguage(node)) return marker + node.text
      const { lead, trail } = edges(node.text)
      return marker + lead + trail
    })
    .join('')
  const translated = splitRun(await translate(joined), pieces.length)
  const whole =
    translated &&
    pieces.every(
      (node, index) =>
        !isMarkedWithLanguage(node) || translated[index]!.trim() === '',
    )
  if (whole) {
    for (const node of open) {
      const { lead, trail } = edges(node.text)
      node.text = lead + translated[pieces.indexOf(node)]!.trim() + trail
    }
    return
  }
  await Promise.all(
    open.map(async (node) => {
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
      } else if (isFootnote(child)) {
        // Its note is a text of its own, beside the sentence it stands in.
        others.push(child)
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
 * which is left as it is). A footnote does not end it. A run of several
 * pieces is sent as one text with a marker before each piece, so the
 * provider translates the sentence; where a marker comes back lost or
 * doubled, the pieces are translated one by one. Each piece stays where it stands in the tree and keeps its own
 * leading and trailing spaces, which keep a bold word apart from the next.
 * A piece an editor marked with a language is a piece of its run whose
 * words stay as written.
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
