export { locationPlugin } from './plugin'
export {
  getLocationOptions,
  getLocationPagesMode,
  type Permission,
  type LocationAccess,
  type LocationOptions,
  type ResolvedLocationOptions,
} from './options'
export { locationField } from './fields/location-field'
export {
  getAcknowledgment,
  getLegalEntitiesByLocation,
  getLegalEntity,
  getMainLocation,
  getOrganizationIdentity,
  getRevenueLocationSlug,
  getSignatureImage,
  getTaxStatement,
} from './entities'
export { LOCATION_PERMISSIONS } from './roles'
export {
  LOCATION_PATHS,
  LOCATION_SEGMENT,
  LOCATION_TREE_PATHS,
  buildLocationPath,
  buildLocationSitePath,
  VCARD_SEGMENT,
} from './lib/routes'
export type * from './types'
