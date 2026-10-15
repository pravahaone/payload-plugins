import type { Payload, Where } from 'payload'

const PUBLISHED = { equals: 'published' } as const

/**
 * Whether a collection keeps its status per language, which Payload does
 * wherever a localized site's collection has a localized field.
 */
export const statusIsPerLanguage = (
  payload: Payload,
  collection: string,
): boolean => {
  // Optional throughout: a rule is also asked with a config and no running
  // Payload (the access matrix), and must answer, not throw.
  const drafts = (
    payload.collections as
      | Record<
          string,
          (typeof payload.collections)[keyof typeof payload.collections]
        >
      | undefined
  )?.[collection]?.config?.versions?.drafts
  return (
    Boolean(payload.config.localization) &&
    typeof drafts === 'object' &&
    drafts?.localizeStatus === true
  )
}

/**
 * "Published", as a query, for a reader in any language. Payload keeps status
 * per language wherever a collection has a localized field (it follows from
 * the fields), so a page published in the default language has no status in
 * another and a query in that one finds nothing, though its fields would
 * have fallen back. The rule here: the default language is the
 * fallback everywhere, so a document exists in a language once published in
 * it or in the default one. Every read rule and public query asks this
 * instead of writing `_status` out; a collection whose status is not per
 * language, or a one-language site, gets the plain clause.
 */
export const publishedWhere = (
  payload: Payload,
  collection: string,
  locale?: null | string,
): Where => {
  const { localization } = payload.config
  if (
    !localization ||
    !statusIsPerLanguage(payload, collection) ||
    locale === localization.defaultLocale
  ) {
    return { _status: PUBLISHED }
  }
  return {
    or: [
      { _status: PUBLISHED },
      { [`_status.${localization.defaultLocale}`]: PUBLISHED },
    ],
  }
}
