import type {
  SerializedEditorState,
  SerializedLexicalNode,
} from '@payloadcms/richtext-lexical/lexical'
import type { FileSize } from 'payload'

/**
 * Returns whether a value is a rich-text field's value; anything else
 * renders nothing.
 */
export const isRichTextValue = (
  value: unknown,
): value is SerializedEditorState =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { root?: unknown }).root === 'object' &&
  (value as { root: null | { children?: unknown } }).root !== null &&
  Array.isArray((value as { root: { children?: unknown } }).root.children)

/** An internal link's target, resolved by `RichText`'s `hrefFor`. */
export type InternalLink = {
  relationTo: string
  /** The linked document, populated when the field was read with depth. */
  value: unknown
}

/**
 * An upload node's document, as far as the renderer reads it, with the
 * nulls the database returns (a file that is no image has no size).
 */
export type UploadDocument = {
  alt?: null | string
  filename?: null | string
  height?: null | number
  mimeType?: null | string
  variants?: Record<
    string,
    Partial<Pick<FileSize, 'height' | 'url' | 'width'>> | undefined
  >
  url?: null | string
  width?: null | number
}

type Node = SerializedLexicalNode & {
  children?: Node[]
  text?: unknown
}

/**
 * Returns the text a node and its descendants carry, for a node that cannot
 * be laid out. Text runs join as written; separate elements, such as the
 * cells of a table row, are set a space apart.
 */
export const getNodeText = (node: SerializedLexicalNode): string => {
  const { children, text } = node as Node
  if (typeof text === 'string') return text
  let joined = ''
  let previousInline = true
  for (const child of children ?? []) {
    const part = getNodeText(child)
    if (!part) continue
    const inline =
      typeof (child as Node).text === 'string' || child.type === 'link'
    if (joined && !(inline && previousInline)) joined += ' '
    joined += part
    previousInline = inline
  }
  return joined
}
