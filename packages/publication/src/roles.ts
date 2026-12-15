import type { PublicationAccess } from './options'

/**
 * The capability name for each of the plugin's permissions, for an app that
 * grants access by role.
 */
export const PUBLICATION_PERMISSIONS = {
  managePublicationFiles: 'publication.managePublicationFiles',
  managePublications: 'publication.managePublications',
  readRestrictedPublications: 'publication.readRestrictedPublications',
  deletePublicationFiles: 'publication.deletePublicationFiles',
} as const satisfies Record<keyof PublicationAccess, string>
