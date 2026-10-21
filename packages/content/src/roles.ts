import type { ContentAccess } from './options'

/**
 * What a Pravaha site passes to `fromRoles` as `access`: the capability
 * that answers each of the module's permissions.
 */
export const CONTENT_PERMISSIONS = {
  manageAlbums: 'content.manageAlbums',
  manageHeaderAndFooter: 'content.manageHeaderAndFooter',
  manageForms: 'content.manageForms',
  updateLegalDocuments: 'content.updateLegalDocuments',
  managePages: 'content.managePages',
  managePosts: 'content.managePosts',
  manageRedirects: 'content.manageRedirects',
  manageTags: 'content.manageTags',
  addPhotos: 'content.addPhotos',
  publishContent: 'content.publishContent',
  manageLegalDocuments: 'content.manageLegalDocuments',
  authorPosts: 'content.authorPosts',
  reindexSearch: 'content.reindexSearch',
} as const satisfies Record<keyof ContentAccess, string>
