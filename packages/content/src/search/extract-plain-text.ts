import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'
import { convertLexicalToPlaintext } from '@payloadcms/richtext-lexical/plaintext'

// The most one document puts in the index: `ILIKE '%q%'` scans every
// character, so the end of a very long document is traded for a predictable
// cost. Beyond this, use full-text search rather than a bigger number.
const MAX_LENGTH = 20_000

/** Deeper than an editor nests by hand; a guard against a cycle in the data. */
const MAX_DEPTH = 40

type Unknown = Record<string, unknown>

const isObject = (value: unknown): value is Unknown =>
  typeof value === 'object' && value !== null

const isEditorState = (
  value: Unknown,
): value is Unknown & SerializedEditorState =>
  isObject(value.root) && value.root.type === 'root'

/**
 * Returns the text a reader sees in a value, for the search index: every
 * Lexical editor state under any key, those in a block in rich text included
 * (the converter does not open blocks), through Payload's plain-text
 * converter, joined and capped. A block's plain string fields and a link's
 * URL are left out, or a common word would match every page.
 * @param data A field's value as `beforeSync` gets it; any shape is safe.
 */
export const extractPlainText = (data: unknown): string => {
  const parts: string[] = []
  let length = 0

  const walk = (node: unknown, depth: number): void => {
    if (depth > MAX_DEPTH || length >= MAX_LENGTH || !isObject(node)) return
    if (isEditorState(node)) {
      const text = convertLexicalToPlaintext({ data: node })
      parts.push(text)
      length += text.length
    }
    for (const value of Array.isArray(node) ? node : Object.values(node)) {
      walk(value, depth + 1)
    }
  }

  walk(data, 0)

  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH)
}
