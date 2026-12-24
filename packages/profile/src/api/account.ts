import type { User } from '@pravahaone/payload-profile/types'
import { getApiRoute, postJson, type Outcome } from '@pravahaone/shared'

/**
 * What a member changes on their own account in one save: any of the
 * account's own fields (the addresses, the phones, the name, the
 * birthdate, the preferences), as the users collection takes them; its
 * field rules and validators decide what stands.
 */
export type AccountChanges = Record<string, unknown>

/** The last save sent for each account, for the next one to wait for. */
const lastSaves = new Map<string, Promise<unknown>>()

/**
 * Saves `changes` on the account: Payload's `PATCH` on the users collection,
 * whose field rules and validators answer. The answer is the account as saved.
 *
 * An account's saves go one after another. A save writes the whole account,
 * so of two that cross, the later write would take back the other's change.
 * One not answered in 30 seconds throws, so that it does not hold the next.
 */
export const saveAccount = (
  userId: number | string,
  changes: AccountChanges,
): Promise<Outcome<{ doc: User }>> => {
  const account = String(userId)
  const send = (): Promise<Outcome<{ doc: User }>> =>
    postJson(`/users/${encodeURIComponent(account)}`, 'PATCH', changes, {
      signal: AbortSignal.timeout(30_000),
    })
  const save = (lastSaves.get(account) ?? Promise.resolve()).then(send, send)
  lastSaves.set(account, save)
  return save
}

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
