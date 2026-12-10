/** Payload, or anything holding its config, as far as the country goes. */
type CountryConfigHolder = {
  config: { admin?: { custom?: Record<string, unknown> } }
}

/**
 * The locale a date, a time, a number or an amount is written in for a
 * person: the language of the page or the message, in the site's country
 * where it has one ("en" in "GB" is "en-GB"). A language that names its own
 * region keeps it ("pt-BR"). With no country it is the language alone.
 */
export const formattingLocale = (
  language: string,
  country?: null | string,
): string =>
  !country || new Intl.Locale(language).region
    ? language
    : new Intl.Locale(language, { region: country }).toString()

/**
 * The site's country, an ISO 3166-1 alpha-2 code (`admin.custom.country`,
 * from `site.country`), where it has one.
 */
export const siteCountryOf = (
  payload: CountryConfigHolder,
): string | undefined => {
  const country = payload.config.admin?.custom?.country
  return typeof country === 'string' && country !== '' ? country : undefined
}
