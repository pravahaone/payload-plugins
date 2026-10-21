const EXTERNAL_PROTOCOL = /^[a-z][a-z0-9+.-]*:/i

/**
 * Prefixes an internal href with the locale unless it already starts with
 * one of `locales`; external, protocol-relative and fragment hrefs pass
 * through.
 */
export function localizeHref(
  locales: readonly string[],
  href: string | null | undefined,
  locale: string,
): string | undefined {
  if (!href) return href ?? undefined

  if (
    EXTERNAL_PROTOCOL.test(href) ||
    href.startsWith('//') ||
    href.startsWith('#')
  ) {
    return href
  }

  if (!href.startsWith('/')) return href

  const firstSegment = href.split('/')[1]
  if (firstSegment && locales.includes(firstSegment)) {
    return href
  }

  return `/${locale}${href}`
}
