/**
 * The plugin, and the field factories an app builds its own collections
 * from. Helpers safe for the browser are at `./lib`.
 *
 * @packageDocumentation
 */
export {
  content,
  CONTENT_BLOCKS,
  contentBlocks,
  CONTENT_PLUGIN_SLUG,
  contentPlugin,
} from './plugin'
export { CONTENT_PATHS } from './paths'
export {
  contentOptions,
  contentSlugsOf,
  type Audience,
  type ContentAccess,
  type ContentOptions,
  type Permission,
  type Recipients,
  type ResolvedContentOptions,
} from './options'
export { CONTENT_PERMISSIONS } from './roles'
export { CONTENT_SLUGS, type ContentSlugs } from './slugs'
export { searchIndex } from './plugins/search'
// The plugins `content()` adds beside the content plugin, for an app that
// installs `contentPlugin` alone.
export { formBuilder } from './plugins/form-builder'
export { redirects } from './plugins/redirects'
export { seo } from './plugins/seo'
export { LEGAL_DOCUMENT_TYPES } from './collections/legal-documents/collection'
export {
  publishedPrivacyVersion,
  publishedTermsVersion,
} from './collections/legal-documents/terms-version'
export type { LegalPolicy } from './legal/policy'
export { legalBodyFromStarter } from './legal/starter'
export { staffOnlyAuthorship } from './authorship'
export { bylineFields } from './fields/byline'
export { link } from './fields/link'
export { linkGroup } from './fields/link-group'
export { optionalLink } from './fields/optional-link'
export { social } from './fields/social'
export { metaGroup, metaTab } from '@pravahaone/payload-fields/seo'
export { hero } from './heros/config'
export {
  editorialRecords,
  facilityField,
  type EditorialRecordsOptions,
} from './records'
export { generatePreviewPath } from './lib/preview-path'
export { followMoves } from './redirects/follow-moves'
export { REDIRECTS_SLUG } from './redirects/rules'
export {
  deriveSlug,
  refuseWhileItHasChildren,
  repathChildren,
  storePath,
} from './tree/path'
export { writeQuietly } from './lib/write-quietly'
export type * from './types'
