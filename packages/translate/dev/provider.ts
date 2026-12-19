import type { TranslationProvider } from '../src/provider/types'

/**
 * Returns a fake provider for the test suites: each text upper-cased and
 * tagged with the target locale, so a test reads what was translated and
 * into what. `calls` keeps every text asked for; `requests` counts the
 * batches; `pairs` keeps each batch's two locales, as `en>es`.
 */
export const fakeProvider = (): TranslationProvider & {
  calls: string[]
  pairs: string[]
  requests: number
} => {
  const provider = {
    calls: [] as string[],
    name: 'fake',
    pairs: [] as string[],
    requests: 0,
    async translate(texts: readonly string[], from: string, to: string) {
      provider.requests += 1
      provider.pairs.push(`${from}>${to}`)
      provider.calls.push(...texts)
      return texts.map((text) => `${text.toUpperCase()} [${to}]`)
    },
  }
  return provider
}
