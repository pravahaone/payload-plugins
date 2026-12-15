import { authClient } from '@pravahaone/payload-profile/auth/client'

/**
 * Sets the account's first and last name through Better Auth's `/update-user`.
 */
export const setNames = (names: { familyName: string; givenName: string }) =>
  authClient.updateUser(names)
