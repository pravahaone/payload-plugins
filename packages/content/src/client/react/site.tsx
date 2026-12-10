'use client'

import { createContext, use, type ReactNode } from 'react'

import { resolveContentSlugs, type ContentSlugs } from '../../slugs'

/** A language the site is in: its code and its own name. */
type SiteLocale = { code: string; label: string }

export type Site = {
  /** The site's country, which dates and amounts are written in. */
  country?: string
  /**
   * The country a form's state field follows when no country field is
   * beside it. Absent, the state is written freely.
   */
  defaultCountry?: string
  locales: readonly SiteLocale[]
  defaultLocale: string
  /**
   * The slugs the site gave the module's collections, where they differ
   * from its own (`contentPlugin({ slugs })`), for a client component that
   * tells one collection's document from another's.
   */
  slugs?: Partial<ContentSlugs>
}

const SiteContext = createContext<Site>({
  // ui-string: a language is named in itself, the same in every locale
  locales: [{ code: 'en', label: 'English' }],
  defaultLocale: 'en',
})

/** Makes the site's locales, default country and slugs available to the module's client components; mount once in the root layout. */
export const SiteProvider = ({
  children,
  site,
}: {
  children: ReactNode
  site: Site
}) => <SiteContext value={site}>{children}</SiteContext>

/** The site as the provider set it, with its locale codes and every slug resolved. */
export const useSite = () => {
  const site = use(SiteContext)
  return {
    ...site,
    localeCodes: site.locales.map((locale) => locale.code),
    slugs: resolveContentSlugs(site.slugs),
    isLocale: (value: unknown): value is string =>
      typeof value === 'string' &&
      site.locales.some((locale) => locale.code === value),
  }
}
