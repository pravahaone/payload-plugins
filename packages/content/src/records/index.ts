/**
 * The editorial records: the plugin, its options, the kinds, and the
 * fields other plugins use. A plugin that needs only these imports this
 * entry, not the package's root, whose collections are typed against
 * generated types that have them.
 *
 * @packageDocumentation
 */
export { dateWithPrecisionField } from './dates'
export { facilityField } from './facility-field'
export type { EditorialRecordsOptions } from './options'
export {
  EDITORIAL_RECORDS_SLUG,
  editorialRecords,
  RECORD_SLUGS,
} from './plugin'
