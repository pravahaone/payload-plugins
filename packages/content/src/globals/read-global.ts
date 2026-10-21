import type {
  DataFromGlobalSlug,
  GlobalSlug,
  Payload,
  TypedLocale,
} from 'payload'

/**
 * Returns a global as a visitor reads it: with access enforced and no
 * user. What it populates is then what a visitor may see (a published page
 * behind a link, and only the id of whoever last edited it), so the whole
 * document can go to a client component. A field or a related document a
 * visitor may not read is left out.
 */
export const readGlobal = <T extends GlobalSlug>(
  payload: Payload,
  slug: T,
  locale: string | undefined,
  depth = 0,
): Promise<DataFromGlobalSlug<T>> => {
  const localization = payload.config.localization
  return payload.findGlobal({
    slug,
    depth,
    locale: locale as TypedLocale,
    fallbackLocale: (localization ? localization.defaultLocale : undefined) as
      | TypedLocale
      | undefined,
    overrideAccess: false,
  })
}
