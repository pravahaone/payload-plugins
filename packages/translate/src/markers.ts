/**
 * Returns the run marker of piece `index`. Where the formatting of rich
 * text changes inside a sentence, the pieces are sent as one text with
 * `⟦0⟧`, `⟦1⟧`, … before each, so the sentence is translated whole and each
 * piece is found again by its marker, wherever the translation moved it.
 */
export const buildRunMarker = (index: number): string => `⟦${index}⟧`

/** Every marker in a text, with the piece's index as its first group. */
export const RUN_MARKERS = /⟦(\d+)⟧/g

/** Returns whether a text carries run markers, which a provider must keep. */
export const hasRunMarkers = (text: string): boolean => /⟦\d+⟧/.test(text)

/**
 * Returns the pieces of a translated run, by index: the text after each
 * marker up to the next, in the order the translation put them. Returns
 * nothing when the markers did not come back as they went: each of `count`
 * once, and nothing but spaces before the first.
 */
export const splitRun = (text: string, count: number): string[] | undefined => {
  const found = [...text.matchAll(RUN_MARKERS)]
  if (found.length !== count || count === 0) return undefined
  if (text.slice(0, found[0]!.index).trim()) return undefined
  const pieces = new Array<string | undefined>(count)
  for (const [position, match] of found.entries()) {
    const index = Number(match[1])
    if (index >= count || pieces[index] !== undefined) return undefined
    const next = found[position + 1]
    pieces[index] = text.slice(
      match.index + match[0].length,
      next ? next.index : text.length,
    )
  }
  return pieces as string[]
}
