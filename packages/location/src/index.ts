export { locationPlugin } from './plugin'
export {
  locationOptions,
  locationPagesMode,
  type Permission,
  type LocationAccess,
  type LocationOptions,
  type ResolvedLocationOptions,
} from './options'
export { locationField } from './fields/location-field'
export {
  acknowledgmentOf,
  legalEntitiesByLocation,
  legalEntityOf,
  mainLocationOf,
  organizationIdentity,
  revenueLocationSlug,
  signatureImage,
  taxStatementOf,
} from './entities'
export { LOCATION_PERMISSIONS } from './roles'
export {
  LOCATION_PATHS,
  LOCATION_SEGMENT,
  LOCATION_TREE_PATHS,
  locationPath,
  locationSitePath,
  VCARD_SEGMENT,
} from './lib/routes'
export type * from './types'
