/**
 * Returns the entry of `table` for `locale`: the one under its exact code,
 * else its language's where the code also names a region (`es` for
 * `es-MX`), else English, which `table` must have.
 */
export const getForLocale = <T>(
  table: Readonly<Record<string, T>>,
  locale: string,
): T => (table[locale] ?? table[locale.split('-')[0]!] ?? table.en)!
