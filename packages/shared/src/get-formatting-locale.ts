/** Payload, or anything holding its config, as far as the country goes. */
type CountryConfigHolder = {
  config: { admin?: { custom?: Record<string, unknown> } }
}

/**
 * Returns the locale a date, a time, a number or an amount is written in
 * for a person: the language of the page or the message, in the app's
 * country where it has one ("en" in "GB" is "en-GB"). A language that names
 * its own region keeps it ("pt-BR"). With no country it is the language.
 */
export const getFormattingLocale = (
  language: string,
  country?: null | string,
): string =>
  !country || new Intl.Locale(language).region
    ? language
    : new Intl.Locale(language, { region: country }).toString()

/**
 * Returns the app's country, an ISO 3166-1 alpha-2 code, from
 * `admin.custom.country`, or undefined where it has none or the value is not
 * such a code (`USA`), which `Intl` cannot take as a region.
 */
export const getSiteCountry = (
  payload: CountryConfigHolder,
): string | undefined => {
  const country = payload.config.admin?.custom?.country
  return typeof country === 'string' && /^[A-Z]{2}$/i.test(country)
    ? country
    : undefined
}
