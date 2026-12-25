/**
 * What a browser, a headless client or a server may import alike: nothing
 * here imports `payload`, `node:*` or `@date-fns/tz`. The server's half is
 * `./payload`, the time-zone arithmetic `./zones`.
 *
 * @packageDocumentation
 */
export { FormRefusal, getFormErrorMessage } from './form-refusal'
export { getId } from './get-id'
export { normalizeEmail } from './normalize-email'
export {
  FOOTNOTE_BLOCK,
  getFootnoteIds,
  isFootnote,
  numberFootnotes,
  type Footnote,
} from './number-footnotes'
export { slugifyUnicode } from './slugify-unicode'
export { getBrowserZone } from './get-browser-zone'
export {
  isZoneName,
  resolveReaderZone,
  getReaderTimezone,
  getSiteTimezone,
} from './resolve-reader-zone'
export {
  formatRefusalMessage,
  getRefusal,
  type Refusal,
  type RefusalTranslator,
} from './refusal'
export {
  requireFetchResult,
  getApiRoute,
  configureRequests,
  fetchDocuments,
  fetchJson,
  getConfiguredLanguage,
  postJson,
  type Outcome,
} from './request'
export {
  formatDateTime,
  formatDateTimeRange,
  buildDateTimeFormatOptions,
} from './format-date-time'
export { getFormattingLocale, getSiteCountry } from './get-formatting-locale'
export { readStored, writeStored, type StorageKind } from './web-storage'
export { getForLocale } from './get-for-locale'
export { findSupportedLocale } from './find-supported-locale'
export { getLocalizedLabel, type LocalizedLabel } from './get-localized-label'
