import { unstable_cache } from 'next/cache.js'
import { getTranslations } from 'next-intl/server'

import type { Payload } from 'payload'

import { getContentOptions, type SiteIdentity } from '../options'
import { CACHE_TTL_SECONDS } from './cache'

/**
 * Returns the readers of the site's identity as every title, feed and card
 * writes it, through `site.identity`, cached per locale.
 */
export const createSiteIdentityReaders = (
  getPayload: () => Promise<Payload>,
) => {
  /** Returns the site's identity in `locale`; empty if none can be read. */
  const getSiteIdentity = (locale: string): Promise<SiteIdentity> =>
    unstable_cache(
      async () => {
        const payload = await getPayload()
        return (
          (await getContentOptions(payload).site.identity?.(payload, locale)) ??
          {}
        )
      },
      ['site-identity', locale],
      { revalidate: CACHE_TTL_SECONDS },
    )().catch(() => ({}))

  /**
   * Returns the site's name in `locale`: the identity's, or the messages'
   * word for a website where it has none.
   */
  const getSiteName = async (locale: string): Promise<string> => {
    const { name } = await getSiteIdentity(locale)
    if (name) return name
    const t = await getTranslations({ locale, namespace: 'content' })
    return t('siteFallback')
  }

  return { siteIdentityOf: getSiteIdentity, siteNameOf: getSiteName }
}
