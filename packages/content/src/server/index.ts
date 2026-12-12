import type { Payload } from 'payload'

import { createFeeds } from './feeds'
import { createGenerateMeta } from './generate-meta'
import { createGlobals } from './globals'
import { createHeaderWidgets } from './header-widgets'
import { createLegalDocuments } from './legal-documents'
import { createRedirectRules } from './redirect-rules'
import { createRedirects } from './redirects'
import { createSiteName } from './site-name'
import { createSitemap } from './sitemap'

export {
  ALBUM_PAGE_SIZE,
  albumAwaitsSignIn,
  readAlbum,
  readAlbums,
} from './albums'
export { addressOfReference } from './redirects'
export { getImageURL } from './generate-meta'
export { mergeOpenGraph } from './merge-open-graph'
export { postKindsOf } from '../collections/posts/kinds'
export { feedPath } from './feeds'
export { listingItems, listingItemsOf } from './listing'

/**
 * Returns the plugin's server-side data access, bound once to the app's
 * Payload: cached reads of globals, redirect rules and legal documents,
 * the site's name, page metadata, the sitemap and the `Redirects`
 * component. Create it in one place and import it from there.
 */
export const contentServer = (getPayload: () => Promise<Payload>) => ({
  ...createFeeds(getPayload),
  ...createGlobals(getPayload),
  ...createHeaderWidgets(getPayload),
  ...createLegalDocuments(getPayload),
  ...createRedirectRules(getPayload),
  ...createSiteName(getPayload),
  generateMeta: createGenerateMeta(getPayload),
  Redirects: createRedirects(getPayload),
  sitemap: createSitemap(getPayload),
})
