import type { Translate } from './resolve'

/** The provider's side of a batch: every text asked for, back in the same order, one for one. */
export type TranslateMany = (texts: string[]) => Promise<string[]>

/** Walks at most this many times: a first to gather, a second for the pieces of runs whose markers did not come back, a last to write. */
const MOST_ROUNDS = 3

/**
 * A walk that asks for its texts one at a time, answered by a provider that
 * translates many at once. The walk runs with a lookup: what is known is
 * answered, what is not is gathered and answered with itself; the gathered
 * texts go to the provider in one request, and the walk runs again, until
 * it asks for nothing new. A walk is pure apart from what it asks, so a
 * second run costs time, not calls. The only text a later round can ask
 * for is a piece of a rich-text run whose markers the provider did not
 * give back, asked for on its own. The same text is asked for once.
 */
export const translateBatched = async <T>(
  walk: (translate: Translate) => Promise<T>,
  translateMany: TranslateMany,
): Promise<T> => {
  const known = new Map<string, string>()
  for (let round = 1; ; round++) {
    const missing = new Set<string>()
    const result = await walk((text) => {
      const translated = known.get(text)
      if (translated === undefined) missing.add(text)
      return Promise.resolve(translated ?? text)
    })
    if (missing.size === 0) return result
    if (round === MOST_ROUNDS) {
      throw new Error(
        `translate: ${missing.size} text(s) still untranslated after ${MOST_ROUNDS} rounds`,
      )
    }
    const texts = [...missing]
    const translated = await translateMany(texts)
    if (translated.length !== texts.length) {
      throw new Error(
        `translate: the provider returned ${translated.length} translation(s) for ${texts.length} text(s)`,
      )
    }
    texts.forEach((text, index) => known.set(text, translated[index]!))
  }
}
