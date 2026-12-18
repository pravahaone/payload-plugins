import type {
  BasePayload,
  CollectionAfterChangeHook,
  PayloadRequest,
  TypeWithID,
} from 'payload'

import { getId } from '@pravahaone/shared'

import { getProfileOptions } from '../options'
import { getStrongSecondSteps } from './second-step'

/**
 * Returns what an account's `twoFactorEnabled` is once a passkey was added,
 * or the authenticator app was added or removed: on with a passkey or a
 * confirmed app, and where `twoFactor.mode` is `'mandatory'`, else off.
 */
export const isSecondStepOn = (
  payload: BasePayload,
  { app, passkey }: { app: boolean; passkey: boolean },
): boolean =>
  app || passkey || getProfileOptions(payload).twoFactor.mode === 'mandatory'

/**
 * Sets an account's `twoFactorEnabled` to `isSecondStepOn`, after a passkey
 * was added or the authenticator app was added or removed. A role that asks
 * for two-step verification reads this field, so a passkey counts from the
 * moment it is added.
 */
export const syncSecondStepFlag = async (
  payload: BasePayload,
  userId: number | string,
  req?: PayloadRequest,
): Promise<void> => {
  const steps = await getStrongSecondSteps(payload, userId, req)
  await payload.db.updateOne({
    collection: 'users',
    data: { twoFactorEnabled: isSecondStepOn(payload, steps) },
    req,
    returning: false,
    where: { id: { equals: userId } },
  })
}

/** A Better Auth passkey row, as far as this hook reads it. */
type PasskeyRow = TypeWithID & {
  user?: null | number | string | { id: number | string }
}

/**
 * Turns two-step on for the account a passkey is added to, by whatever route
 * made the row or moved it (the Security tab, a merge of two accounts). An
 * account that loses one keeps two-step on: only its owner turns it off.
 */
export const syncSecondStepFlagOnPasskeyChange: CollectionAfterChangeHook<
  PasskeyRow
> = async ({ doc, operation, previousDoc, req }) => {
  const owner = getId(doc.user)
  const before = operation === 'update' ? getId(previousDoc?.user) : undefined
  if (owner === undefined || String(owner) === String(before)) return doc
  await syncSecondStepFlag(req.payload, owner, req)
  return doc
}
