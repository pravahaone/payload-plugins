/**
 * Returns the code of the locale a document was first written in, as the
 * admin panel reads it: the stored `sourceLocale` where the app still has
 * that locale, else the default locale.
 */
export const getSourceLocaleCode = (
  localization:
    | undefined
    | { defaultLocale: string; locales: readonly { code: string }[] },
  stored: unknown,
): string | undefined =>
  localization?.locales.some((candidate) => candidate.code === stored)
    ? (stored as string)
    : localization?.defaultLocale
