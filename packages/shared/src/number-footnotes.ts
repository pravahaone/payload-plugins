/** The slug of the footnote's inline block, as the stored nodes name it. */
export const FOOTNOTE_BLOCK = 'footnote'

/** A footnote to list: its number, and its note as a rich-text value. */
export type Footnote = { note: unknown; number: number }

type Node = Record<string, unknown> & { children?: unknown }
type FootnoteNode = Node & { fields: { note?: unknown }; number?: number }

/**
 * Returns whether a rich-text node is a footnote: the block with a rich text
 * as its note, or with nothing yet. An app's own block may have its slug.
 */
export const isFootnote = (node: unknown): node is FootnoteNode => {
  const { fields, type } = (node ?? {}) as {
    fields?: Record<string, unknown>
    type?: unknown
  }
  if (type !== 'inlineBlock' || fields?.blockType !== FOOTNOTE_BLOCK) {
    return false
  }
  const { blockName: _name, blockType: _type, id: _id, note, ...own } = fields
  return note
    ? typeof note === 'object' && 'root' in note
    : Object.keys(own).length === 0
}

/**
 * Returns the ids that link a footnote's reference and its note. The dot
 * keeps them apart from a heading's anchor, which never holds one.
 */
export const getFootnoteIds = (
  number: number,
): { note: string; reference: string } => ({
  note: `fn.${number}`,
  reference: `fnref.${number}`,
})

const hasWords = (value: unknown): boolean => {
  if (typeof value !== 'object' || value === null) return false
  const { text } = value as { text?: unknown }
  return typeof text === 'string'
    ? text.trim() !== ''
    : Object.values(value).some(hasWords)
}

/**
 * Returns an element's children with the footnotes a page can show: one
 * without words is left out, and one inside a link
 * follows it, since a link cannot hold another.
 */
const arrange = (children: Node[]): Node[] =>
  children
    .flatMap((child) => {
      const inner = child.children
      if (!Array.isArray(inner) || !/^(auto)?link$/.test(String(child.type))) {
        return [child]
      }
      return [
        { ...child, children: inner.filter((node) => !isFootnote(node)) },
        ...(inner.filter(isFootnote) as Node[]),
      ]
    })
    .filter((child) => !isFootnote(child) || hasWords(child.fields.note))

/**
 * Returns a copy of a rich text, or of a page's fields, with a `number` on
 * every footnote in reading order, and the footnotes to list after it. A
 * footnote that has a number keeps it and is not listed again, so a page of
 * several texts numbers them all in one call and lists them once. The
 * number is never stored. A document that is linked to is left out.
 */
export const numberFootnotes = <T>(
  value: T,
): { footnotes: Footnote[]; value: T } => {
  const footnotes: Footnote[] = []
  const visit = (each: unknown): void => {
    if (typeof each !== 'object' || each === null || 'updatedAt' in each) return
    if (isFootnote(each)) {
      if (each.number !== undefined) return
      each.number = footnotes.length + 1
      footnotes.push({ note: each.fields.note, number: each.number })
      return
    }
    const node = each as Node
    if (Array.isArray(node.children)) node.children = arrange(node.children)
    Object.values(node).forEach(visit)
  }
  const copy = structuredClone(value)
  visit(copy)
  return { footnotes, value: copy }
}
