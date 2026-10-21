import { slugify } from 'payload/shared'

/**
 * Returns an allocator that derives each heading's anchor from its text,
 * called for a body's headings in order. Lexical's heading node keeps no
 * id, and one written into the stored JSON is dropped at the next save, so
 * every renderer of a body derives the same anchors this way. A repeated
 * heading gets `-2`, `-3`, the first number no other anchor holds; text
 * `slugify` reduces to nothing gets its position. A renamed heading gets a
 * new anchor.
 */
export const headingAnchors = (): ((text: string) => string) => {
  const used = new Set<string>()
  let position = 0
  return (text) => {
    position += 1
    const slug = slugify(text) ?? ''
    const base = /[a-z0-9]/i.test(slug) ? slug : `heading-${position}`
    let anchor = base
    for (let count = 2; used.has(anchor); count += 1) {
      anchor = `${base}-${count}`
    }
    used.add(anchor)
    return anchor
  }
}
