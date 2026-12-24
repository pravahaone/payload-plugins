/** Returns the entry of `supported` for a code, or for its language alone. */
const findEntry = <T extends string>(
  supported: readonly T[],
  code: string,
): T | undefined => {
  const find = (wanted: string) =>
    supported.find((entry) => entry.toLowerCase() === wanted)
  const wanted = code.toLowerCase()
  return find(wanted) ?? find(wanted.split('-')[0]!)
}

/**
 * Returns the language to ask an outside service for, out of those it
 * supports: the page's, else the app's default one, else undefined, which
 * leaves the choice to the service. A code is compared in any case, then
 * without its region (`es` for `es-MX`).
 */
export const findSupportedLocale = <T extends string>(
  supported: readonly T[],
  locale: string,
  defaultLocale: string,
): T | undefined =>
  findEntry(supported, locale) ?? findEntry(supported, defaultLocale)
