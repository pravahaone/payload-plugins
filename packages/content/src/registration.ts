/**
 * What an app that registers its plugins with its own tools reads: the
 * resolved options, the paths the routes occupy, and the legal documents'
 * dashboard items and policy readers. Nothing here imports the collections'
 * configs, so an app whose generated types lack them can import it.
 *
 * @packageDocumentation
 */
export {
  getContentOptions,
  getContentSlugMap,
  type SiteIdentity,
} from './options'
export { CONTENT_PATHS, getBiographyPath, getGlossaryPath } from './paths'
export { REDIRECTS_SLUG } from './redirects/rules'
export {
  completeLegalFeatureOptions,
  getFormRetentionDays,
} from './legal/features'
export { legalNudges } from './legal/nudges'
