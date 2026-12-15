import type { UserDocument } from '@pravahaone/payload-profile/types'
import { fetchDocuments } from '@pravahaone/shared'

/**
 * Returns the files staff keep for the member, newest first; nothing where the
 * server did not answer.
 */
export const fetchUserDocuments = (
  userId: number | string,
): Promise<null | UserDocument[]> =>
  fetchDocuments<UserDocument>(
    `/user-documents?where[owner][equals]=${encodeURIComponent(String(userId))}&depth=0&limit=100&sort=-createdAt`,
  )
