import type { User } from '@pravahaone/payload-profile/types'
import { getApiRoute, postJson, type Outcome } from '@pravahaone/shared'

/**
 * What a member changes on their own account in one save: any of the
 * account's own fields (the addresses, the phones, the name, the
 * birthdate, the preferences), as the users collection takes them; its
 * field rules and validators decide what stands.
 */
export type AccountChanges = Record<string, unknown>

/**
 * Saves `changes` on the account: Payload's `PATCH` on the users collection,
 * whose field rules and validators answer. The answer is the account as saved.
 */
export const saveAccount = (
  userId: number | string,
  changes: AccountChanges,
): Promise<Outcome<{ doc: User }>> =>
  postJson(`/users/${encodeURIComponent(String(userId))}`, 'PATCH', changes)

/**
 * Accepts the terms in force: the version the server holds is stamped, never
 * one the page names.
 */
export const acceptTerms = (): Promise<Outcome<unknown>> =>
  postJson('/users/accept-terms', 'POST')

/**
 * Returns where the signed-in member downloads what the app holds about them,
 * as one JSON file.
 */
export const getDataExportUrl = (): string =>
  `${getApiRoute()}/users/export-data`
