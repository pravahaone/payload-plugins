import type { PublicationAccess } from './options'

/**
 * What a Pravaha site passes to `fromRoles` as `access`: the capability
 * that answers each of the module's permissions.
 */
export const PUBLICATION_PERMISSIONS = {
  managePublicationFiles: 'publication.managePublicationFiles',
  managePublications: 'publication.managePublications',
  readRestrictedPublications: 'publication.readRestrictedPublications',
  deletePublicationFiles: 'publication.deletePublicationFiles',
} as const satisfies Record<keyof PublicationAccess, string>
