import { seoPlugin } from '@payloadcms/plugin-seo'
import type { GenerateTitle, GenerateURL } from '@payloadcms/plugin-seo/types'
import type { Plugin } from 'payload'

import {
  PLUGIN_ORDER,
  getDefaultLocale,
  isSiteLocale,
  getSiteLocaleCodes,
} from '@pravahaone/shared/payload'

import { getContentOptions } from '../options'
import { findSearchableEntry } from '../search/searchable-entries'
import type { Page, Post } from '../types'

/**
 * Returns the document's own title for its SEO title. `generateMeta` adds
 * the site's name when the page is served, so the stored title holds none.
 */
const generateTitle: GenerateTitle<Post | Page> = ({ doc }) => doc?.title ?? ''

/**
 * Returns the search preview's URL: the document's own, in the locale
 * edited, as the searchable registry builds it (a page by its stored path,
 * a legal document under its own segment). A collection the registry does
 * not hold, or a document with no path yet, previews the server's root.
 */
const generateURL: GenerateURL<Post | Page> = ({
  collectionSlug,
  doc,
  locale,
  req,
}) => {
  const url = req.payload.config.serverURL
  const entry = collectionSlug
    ? findSearchableEntry(req.payload, collectionSlug)
    : undefined
  const record = (doc ?? {}) as unknown as Record<string, unknown>
  const stored = entry?.addressField ? record[entry.addressField] : undefined
  const address =
    typeof stored === 'string' && stored
      ? stored
      : typeof record.slug === 'string'
        ? record.slug
        : undefined
  const path =
    entry && address
      ? entry.href(
          getSiteLocaleCodes(req.payload),
          address,
          isSiteLocale(req.payload, locale)
            ? locale
            : getDefaultLocale(req.payload),
        )
      : undefined
  return path ? `${url}${path}` : url
}

const generation = seoPlugin({
  generateTitle,
  generateURL,
})

/**
 * Payload's SEO plugin, generating the SEO fields of every collection that
 * places them itself (such as with `metaTab`). It authorizes the
 * collections it finds carrying them, so it runs after every plugin
 * (`PLUGIN_ORDER.overAll`). With `disabled`, it adds the strings and none
 * of the endpoints that generate.
 */
export const seo: Plugin = async (config) => {
  const installed = await generation(config)
  return getContentOptions(config).disabled
    ? { ...installed, endpoints: config.endpoints }
    : installed
}
seo.options = generation.options
seo.order = PLUGIN_ORDER.overAll
seo.slug = generation.slug
