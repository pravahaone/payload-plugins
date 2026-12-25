import { slugifyUnicode } from '@pravahaone/shared'

/** A rich-text node, as far as its text goes. */
type TextNode = { children?: unknown[]; text?: unknown }

/**
 * Returns the text a heading's anchor is derived from: the text of its
 * descendants joined as written, trimmed. Empty text means the heading has
 * no anchor. Anchors agree across renderers only while each reads a
 * heading's text this way.
 */
export const getHeadingText = (node: TextNode): string => {
  const joined = (each: TextNode): string =>
    typeof each.text === 'string'
      ? each.text
      : ((each.children ?? []) as TextNode[]).map(joined).join('')
  return joined(node).trim()
}

/**
 * Returns an allocator that derives each heading's anchor from its text,
 * called for a body's headings in order. Lexical's heading node keeps no
 * id, and one written into the stored JSON is dropped at the next save, so
 * every renderer of a body derives the same anchors this way. A repeated
 * heading gets `-2`, `-3`, the first number no other anchor holds; text with
 * no letter or number, in any script, gets its position. A renamed heading
 * gets a new anchor.
 */
export const createHeadingAnchors = (): ((text: string) => string) => {
  const used = new Set<string>()
  let position = 0
  return (text) => {
    position += 1
    const slug = slugifyUnicode(text)
    const base = /[\p{L}\p{N}]/u.test(slug) ? slug : `heading-${position}`
    let anchor = base
    for (let count = 2; used.has(anchor); count += 1) {
      anchor = `${base}-${count}`
    }
    used.add(anchor)
    return anchor
  }
}
