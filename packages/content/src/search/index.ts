/**
 * Search on the server: the index (`@payloadcms/plugin-search`) and the two
 * queries the palette and the search page use.
 *
 * @packageDocumentation
 */
export { findSearchableEntry, getSearchConfig } from './searchable-entries'
export { extractPlainText } from './extract-plain-text'
export {
  getSearchResults,
  countSearchResults,
  getPaletteResults,
} from './get-search-results'
export { syncEveryLanguage } from './sync'
