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
export { CONTENT_PATHS, getBiographyPath, getGlossaryPath } from './paths'
export {
  getContentOptions,
  getContentSlugMap,
  type Audience,
  type ContentAccess,
  type ContentOptions,
  type Permission,
  type Recipients,
  type ResolvedContentOptions,
} from './options'
export { CONTENT_PERMISSIONS } from './permissions'
export { CONTENT_SLUGS, type ContentSlugMap } from './slugs'
export { searchIndex } from './plugins/search'
// The plugins `content()` adds beside the content plugin, for an app that
// installs `contentPlugin` alone.
export { formBuilder } from './plugins/form-builder'
export { redirects } from './plugins/redirects'
export { seo } from './plugins/seo'
export { LEGAL_DOCUMENT_TYPES } from './collections/legal-documents/collection'
export {
  getPrivacyVersion,
  getTermsVersion,
} from './collections/legal-documents/terms-version'
export type { LegalPolicy } from './legal/policy'
export { buildLegalBodyFromTemplate } from './legal/starter'
export { restrictAuthorshipToStaff } from './authorship'
export { bylineFields } from './fields/byline'
export { footnoteBlock } from './blocks/footnote/config'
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
export { createMoveRedirectHooks } from './redirects/create-move-redirect-hooks'
export { REDIRECTS_SLUG } from './redirects/rules'
export {
  setSlugFromTitle,
  assertNoChildren,
  syncChildPaths,
  saveTreePath,
} from './tree/path'
export { updateWithoutHooks } from './lib/update-without-hooks'
export type * from './types'
