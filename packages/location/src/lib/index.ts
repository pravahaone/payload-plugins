/**
 * Pure functions over a location's data, with no Payload or Node
 * dependency, so that client components can import them.
 * @packageDocumentation
 */
export { getAddress } from './get-address'
export { buildPlaceJsonLd } from './json-ld'
export {
  LOCATION_PATHS,
  LOCATION_SEGMENT,
  LOCATION_TREE_PATHS,
  buildLocationPath,
  buildLocationSitePath,
  VCARD_SEGMENT,
} from './routes'
export { getOccurrences } from './occurrences'
export { getLocationTimezone } from './time-zone'
export { buildVCard, buildVCardFilename } from './vcard'
