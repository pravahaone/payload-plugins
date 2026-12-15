import type {
  Media as MediaDocument,
  QuoteBlock as QuoteBlockProps,
} from '../types'
import { buildPagePath } from './build-page-path'

/**
 * A saying as a block draws it, whether a checked quote from the records or
 * one typed in a block: the words in the reader's language, the original
 * in its own script with its language, and who said it and where.
 */
export type Saying = {
  /** A source that is not a person or has no record: a report, a committee. */
  attribution?: string
  /** The address of where the words are from, if anywhere online. */
  cite?: string
  /** The words as first said or written, and their BCP 47 language tag. */
  original?: { lang: string; text: string }
  /** Volume, section, page or date. */
  reference?: string
  /** Who said it: their name, page and portrait, as far as they were read. */
  speaker?: { href?: string; name: string; portrait?: MediaDocument }
  /** The words in the reader's language. */
  text: string
  /** Whose translation the words are, where they are one. */
  translator?: string
  /** The original in Latin letters, for reading aloud. */
  transliteration?: string
  /** The work the words are from. */
  work?: string
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value : undefined

/**
 * Returns who said it, from their biography as far as it was read: the
 * name, its link where the record has one, and the portrait.
 */
const getSpeaker = (person: unknown): Saying['speaker'] => {
  if (!person || typeof person !== 'object') return undefined
  const { link, name, portrait } = person as {
    link?: { page?: unknown; type?: unknown; url?: unknown } | null
    name?: unknown
    portrait?: unknown
  }
  const shown = text(name)
  if (!shown) return undefined
  const href =
    link?.type === 'url'
      ? text(link.url)
      : link?.type === 'page' && link.page && typeof link.page === 'object'
        ? buildPagePath(link.page) || '/'
        : undefined
  return {
    ...(href ? { href } : {}),
    name: shown,
    ...(portrait && typeof portrait === 'object'
      ? { portrait: portrait as MediaDocument }
      : {}),
  }
}

/**
 * Returns a saying from a quote record, as far as it was read: with its
 * speaker where the record was read one level deeper, else without.
 */
export const getSayingFromRecord = (record: unknown): Saying | undefined => {
  if (!record || typeof record !== 'object') return undefined
  const quote = record as Record<string, unknown>
  const words = text(quote.text)
  if (!words) return undefined
  const original = text(quote.original)
  const lang = text(quote.originalLanguage)
  return {
    ...(text(quote.cite) ? { cite: text(quote.cite) } : {}),
    ...(original && lang ? { original: { lang, text: original } } : {}),
    ...(text(quote.reference) ? { reference: text(quote.reference) } : {}),
    ...(getSpeaker(quote.speaker)
      ? { speaker: getSpeaker(quote.speaker) }
      : {}),
    text: words,
    ...(text(quote.translator) ? { translator: text(quote.translator) } : {}),
    ...(text(quote.transliteration)
      ? { transliteration: text(quote.transliteration) }
      : {}),
    ...(text(quote.work) ? { work: text(quote.work) } : {}),
  }
}

/**
 * Returns the saying a block holds: the record it picked, where the record
 * was read, else the words typed in it. Undefined for a picked record not
 * read past its id, or for a block with no words.
 */
export const getSaying = (
  block: Pick<
    QuoteBlockProps,
    'attribution' | 'cite' | 'quote' | 'source' | 'text'
  >,
): Saying | undefined => {
  if (block.quote) return getSayingFromRecord(block.quote)
  const words = text(block.text)
  if (!words) return undefined
  return {
    ...(text(block.attribution)
      ? { attribution: text(block.attribution) }
      : {}),
    ...(text(block.cite) ? { cite: text(block.cite) } : {}),
    ...(getSpeaker(block.source) ? { speaker: getSpeaker(block.source) } : {}),
    text: words,
  }
}
