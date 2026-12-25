import type { PayloadRequest } from 'payload'
import { slugify, type Slugify } from 'payload/shared'

import { slugifyUnicode } from '../slugify-unicode'

/**
 * Returns whether a save is in the site's default language, as every save is
 * on a site with one language.
 */
export const isDefaultLocale = ({
  locale,
  payload,
}: Pick<PayloadRequest, 'locale' | 'payload'>): boolean => {
  const { localization } = payload.config
  return (
    !localization ||
    !locale ||
    locale === 'all' ||
    locale === localization.defaultLocale
  )
}

/**
 * The `slugify` option of a Payload `slug` field. A slug made in the site's
 * default language keeps the letters of every script (`slugifyUnicode`), and
 * one made in another language is Payload's own. A slug the document already
 * has is kept in both, since one slug serves every language.
 */
export const slugifyValue: Slugify = ({ data, req, valueToSlugify }) => {
  if (typeof valueToSlugify !== 'string') return undefined
  const slug = slugifyUnicode(valueToSlugify)
  const isSlug = valueToSlugify === data?.slug && valueToSlugify === slug
  return isSlug || isDefaultLocale(req) ? slug : slugify(valueToSlugify)
}
