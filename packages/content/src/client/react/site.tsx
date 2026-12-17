'use client'

import { createContext, use, type ReactNode } from 'react'

import { resolveContentSlugs, type ContentSlugMap } from '../../slugs'

/** A language the site is in: its code and its own name. */
type SiteLocale = { code: string; label: string }

export type Site = {
  /** The panel's path, `routes.admin`, which takes no language; `/admin`. */
  adminRoute?: string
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
   * The app's slugs, where not the defaults (`contentPlugin({ slugMap })`),
   * for a client component that tells collections' documents apart.
   */
  slugMap?: Partial<ContentSlugMap>
}

const SiteContext = createContext<Site>({
  // ui-string: a language is named in itself, the same in every locale
  locales: [{ code: 'en', label: 'English' }],
  defaultLocale: 'en',
})

/** The site's provider for the plugin's client components; mount it once. */
export const SiteProvider = ({
  children,
  site,
}: {
  children: ReactNode
  site: Site
}) => <SiteContext value={site}>{children}</SiteContext>

/** Returns the site as the provider set it, with every slug resolved. */
export const useSite = () => {
  const site = use(SiteContext)
  return {
    ...site,
    adminRoute: site.adminRoute ?? '/admin',
    localeCodes: site.locales.map((locale) => locale.code),
    slugMap: resolveContentSlugs(site.slugMap),
    isLocale: (value: unknown): value is string =>
      typeof value === 'string' &&
      site.locales.some((locale) => locale.code === value),
  }
}
