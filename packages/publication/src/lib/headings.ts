import { headingAnchors } from '@pravahaone/payload-content/lib'

/** A heading of an entry's body, for the in-page table of contents. */
export type Heading = { id: string; level: number; text: string }

type Node = {
  children?: Node[]
  tag?: string
  text?: string
  type?: string
}

const isHeading = (node: Node): node is Node & { tag: string } =>
  node.type === 'heading' && typeof node.tag === 'string'

const textOf = (node: Node): string =>
  typeof node.text === 'string'
    ? node.text
    : (node.children ?? []).map(textOf).join('')

const walk = (node: Node, visit: (node: Node) => void) => {
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}

/**
 * The headings of a rich-text body, in order, each with the anchor the
 * site's renderer gives it: derived from the text through the content
 * module's `headingAnchors`, the same walk in the same order, so the table
 * links to what the page renders. A heading with no text has no anchor and
 * is not listed.
 */
export const extractHeadings = (value: unknown): Heading[] => {
  const root = (value as { root?: Node } | null)?.root
  if (!root) return []
  const anchorOf = headingAnchors()
  const found: Heading[] = []
  walk(root, (node) => {
    if (!isHeading(node)) return
    const text = textOf(node).trim()
    if (!text) return
    found.push({
      id: anchorOf(text),
      level: Number(node.tag.replace(/\D/g, '')) || 2,
      text,
    })
  })
  return found
}
