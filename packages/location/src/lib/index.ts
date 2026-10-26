/**
 * Pure functions over a location's data, with no Payload or Node
 * dependency, so that client components can import them.
 * @packageDocumentation
 */
export { addressOf } from './address-of'
export { placeJsonLd } from './json-ld'
export {
  LOCATION_PATHS,
  LOCATION_SEGMENT,
  LOCATION_TREE_PATHS,
  locationPath,
  locationSitePath,
  VCARD_SEGMENT,
} from './routes'
export { timeZoneOf } from './time-zone'
export { buildVCard, vCardFilename } from './vcard'
