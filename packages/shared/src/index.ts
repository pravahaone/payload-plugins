/**
 * What a browser, a headless client or a server may import alike: nothing
 * here imports `payload`, `node:*` or `@date-fns/tz`. The server's half is
 * `./payload`, the time-zone arithmetic `./zones`.
 *
 * @packageDocumentation
 */
export { FormRefusal, formError } from './form-refusal'
export { idOf } from './id-of'
export { normalizeEmail } from './email-address'
export { browserZone } from './browser-zone'
export { isZoneName, readerZone, readerZoneOf, siteZoneOf } from './reader-zone'
export {
  refusalMessage,
  refusalOf,
  type Refusal,
  type RefusalTranslator,
} from './refusal'
export {
  answered,
  api,
  configureRequests,
  docsOf,
  read,
  requestLanguage,
  send,
  type Outcome,
} from './request'
export {
  formatDateTime,
  formatDateTimeRange,
  zoneOptions,
} from './format-date-time'
export { formattingLocale, siteCountryOf } from './formatting-locale'
export { readStored, writeStored, type StorageKind } from './web-storage'
export { shippedFor } from './shipped-for'
export { labelIn, type LocalizedLabel } from './label-in'
