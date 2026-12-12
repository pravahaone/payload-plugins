/**
 * Search on the server: the index (`@payloadcms/plugin-search`) and the two
 * queries the palette and the search page use.
 *
 * @packageDocumentation
 */
export { searchableEntry, searchConfig } from './config'
export { extractPlainText } from './extract-plain-text'
export { indexSearch, indexSearchCount, paletteSearch } from './index-search'
export { syncEveryLanguage } from './sync'
