import type { LabelFunction } from 'payload'

/**
 * Returns a plugin's label helpers over its translations: `tr`, a label or
 * a description read at render time, and `everyLanguage`, one string in
 * every language for a slot Payload takes as a record.
 *
 * @example
 * ```ts
 * export const { everyLanguage, tr } = createLabelHelpers<
 *   StoreTranslationKeys,
 *   File
 * >(translations)
 * ```
 */
export const createLabelHelpers = <Keys extends string, File>(
  translations: Readonly<Record<string, { translations: File }>>,
) => ({
  everyLanguage: (pick: (file: File) => string): Record<string, string> =>
    Object.fromEntries(
      Object.entries(translations).map(([language, { translations: file }]) => [
        language,
        pick(file),
      ]),
    ),
  tr:
    (key: Keys) =>
    ({ t }: Pick<Parameters<LabelFunction>[0], 't'>): string =>
      t(key as never),
})
