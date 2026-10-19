/**
 * A translation service, as the plugin calls it: `name`, and one method.
 * The job calls `translate` once per document and locale with every text
 * still to translate, and wants them back in the same order, one for one;
 * a service with a request limit splits the batch itself.
 *
 * A text may carry run markers (`⟦0⟧`, `⟦1⟧`, …) where rich text's
 * formatting changes inside a sentence: each must come back once, beside
 * the words it went with. A translation that loses one is not used, and
 * the pieces are asked for one by one instead, so a service that cannot
 * keep markers costs a second request, never wrong text.
 */
export type TranslationProvider = {
  name: string
  translate(
    texts: readonly string[],
    from: string,
    to: string,
  ): Promise<string[]>
}
