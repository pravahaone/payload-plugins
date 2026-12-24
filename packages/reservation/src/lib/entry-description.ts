import { convertLexicalToPlaintext } from '@payloadcms/richtext-lexical/plaintext'

/** The most characters of an event's description a calendar entry holds. */
const MAX_LENGTH = 300

/**
 * Returns `text` cut between words to at most `MAX_LENGTH` characters, the
 * ellipsis counted. `Intl.Segmenter` finds the words of a script that writes no
 * spaces too.
 */
const cutText = (text: string, locale: string): string => {
  if (text.length <= MAX_LENGTH) return text
  let end = 0
  const words = new Intl.Segmenter(locale, { granularity: 'word' })
  for (const { index, segment } of words.segment(text)) {
    if (index + segment.length >= MAX_LENGTH) break
    end = index + segment.length
  }
  return `${text.slice(0, end).trimEnd()}…`
}

/**
 * Builds the description of an event's calendar entries: the start of the
 * event's own as plain text, an empty line, and the address of its page, or the
 * address alone for an event with no description.
 */
export const buildEntryDescription = (
  description: Parameters<typeof convertLexicalToPlaintext>[0]['data'] | null,
  url: string,
  locale: string,
): string => {
  const text = description
    ? convertLexicalToPlaintext({ data: description })
        .replace(/\n{3,}/g, '\n\n')
        .trim()
    : ''
  return text ? `${cutText(text, locale)}\n\n${url}` : url
}
