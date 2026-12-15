import type { Translate } from './resolve-field'

/** A provider's batch call: the texts translated, in the same order. */
export type TranslateMany = (texts: string[]) => Promise<string[]>

/**
 * The most rounds a walk takes: one to gather, one for the pieces of runs
 * whose markers did not come back, and one to write.
 */
const MOST_ROUNDS = 3

/**
 * Runs `walk`, which asks for texts one at a time, against a provider that
 * translates many at once: each round answers what `known` holds, gathers
 * the rest, sends them in one request and runs the walk again, until it
 * asks for nothing new. `walk` must change nothing but what it returns,
 * since it runs once per round. `known` keeps every answer for a later walk.
 */
export const translateBatched = async <T>(
  walk: (translate: Translate) => Promise<T>,
  translateMany: TranslateMany,
  known = new Map<string, string>(),
): Promise<T> => {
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
