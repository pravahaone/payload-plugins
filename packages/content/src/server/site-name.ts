import { unstable_cache } from 'next/cache'
import { getTranslations } from 'next-intl/server'

import type { Payload } from 'payload'

import { contentOptions, type SiteIdentity } from '../options'
import { CACHE_TTL_SECONDS } from './cache'

/**
 * The site's identity as every title, feed and card writes it, read through
 * the reader the site passed (`site.identity`) and cached per language.
 */
export const createSiteName = (getPayload: () => Promise<Payload>) => {
  /** The site's identity in `locale`; empty where the site passed no reader or it cannot be read. */
  const siteIdentityOf = (locale: string): Promise<SiteIdentity> =>
    unstable_cache(
      async () => {
        const payload = await getPayload()
        return (
          (await contentOptions(payload).site.identity?.(payload, locale)) ?? {}
        )
      },
      ['site-identity', locale],
      { revalidate: CACHE_TTL_SECONDS },
    )().catch(() => ({}))

  /**
   * The site's name in `locale`: the identity's, or the messages' word for a
   * website where it has none.
   */
  const siteNameOf = async (locale: string): Promise<string> => {
    const { name } = await siteIdentityOf(locale)
    if (name) return name
    const t = await getTranslations({ locale, namespace: 'content' })
    return t('siteFallback')
  }

  return { siteIdentityOf, siteNameOf }
}
