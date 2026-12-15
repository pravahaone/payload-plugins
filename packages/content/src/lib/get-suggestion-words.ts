/** The most words of a message that are looked up, the longest first. */
const MOST_WORDS = 6

/**
 * Returns the words of a message a page suggestion looks up: its longest
 * distinct words of four letters or more, in any script. Picked in the
 * browser before anything is sent, so the message itself never leaves the
 * page.
 */
export const getSuggestionWords = (text: string, locale: string): string[] =>
  [
    ...new Set(
      (text.toLocaleLowerCase(locale).match(/[\p{L}\p{N}]{4,}/gu) ?? []).slice(
        0,
        60,
      ),
    ),
  ]
    .sort((a, b) => b.length - a.length)
    .slice(0, MOST_WORDS)
