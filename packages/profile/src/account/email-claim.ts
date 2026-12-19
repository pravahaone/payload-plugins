import type { BetterAuthOptions } from 'better-auth'

import type { BasePayload } from 'payload'

import { sendHeldAddressNotice } from '../auth/closed-account-notice'
import type { User } from '../types'
import { releaseExpiredEmailClaim } from './address-claim'
import { deleteUnfinishedAccount } from './unfinished-account'
import { getEmailOwner, normalizeEmail, updateEmailRows } from './user-emails'

const CLAIMED_ELSEWHERE_ERROR = 'EMAIL_CLAIMED_BY_ANOTHER_PROFILE'
const CLAIMED_ELSEWHERE_MESSAGE =
  'This email is already registered to a different account. Sign in with that account, then link this one from your profile page.'

/**
 * Returns the live holder of `email`, once a closed profile's expired claim has
 * been released; the whole document, so a caller wanting `users.email` reads
 * once.
 */
const resolveClaim = async (
  email: string,
  payload: BasePayload,
): Promise<User | undefined> => {
  const found = await getEmailOwner({ address: email, payload })

  if (!found) return undefined

  if (await releaseExpiredEmailClaim({ email, payload })) return undefined

  return found.owner
}

/**
 * Returns the id of the profile holding `email` anywhere in `users.emails`,
 * primary or not, trashed or not, or undefined; a claim that can be released
 * counts as none. An email change asks this first, since Better Auth's
 * `/change-email` checks `users.email` alone.
 */
export const getClaimOwner = async (
  email: string,
  payload: BasePayload,
): Promise<string | undefined> => {
  const owner = await resolveClaim(email, payload)

  return owner ? String(owner.id) : undefined
}

/**
 * Returns the primary address of the profile holding `email`, or undefined. A
 * provider's address mapped to it lets a sign-in by a verified secondary
 * address link by email rather than create a user.
 */
export const getClaimPrimaryEmail = async (
  email: string,
  payload: BasePayload,
): Promise<string | undefined> => {
  const owner = await resolveClaim(email, payload)

  return typeof owner?.email === 'string' ? owner.email : undefined
}

/**
 * Adds a newly linked address to the profile's `users.emails` unless it is
 * there already (`address` is unique). Best-effort: a failed write is logged
 * and never fails the link.
 */
const recordLinkedEmailClaim = async (
  email: string,
  ownerId: string,
  payload: BasePayload,
): Promise<void> => {
  try {
    const address = normalizeEmail(email)

    await updateEmailRows({
      mutate: (rows) =>
        rows.some((row) => row.address === address)
          ? rows
          : [...rows, { address, isPrimary: false }],
      payload,
      userId: ownerId,
    })
  } catch (error) {
    payload.logger.warn({
      err: error,
      msg:
        'Could not record a linked account’s email in the users.emails ' +
        'registry. The account link itself still succeeded.',
    })
  }
}

type ValidateUserInfo = NonNullable<
  BetterAuthOptions['user']
>['validateUserInfo']

/**
 * Returns Better Auth's `user.validateUserInfo` hook, which sees the address
 * and the target profile on sign-up, link and sign-in. A new profile never
 * takes an address another holds; a link or sign-in passes only when the
 * address is unclaimed or already the same profile's, and a link records a
 * new address as verified and secondary when the provider asserts it
 * verified. A signed-in member's link reaches this before Better Auth checks
 * that assertion. Where the address is held by an account the provider made
 * and its owner never finished, the link deletes that account and passes.
 *
 * A refusal is returned, never thrown: Better Auth replaces a thrown error
 * with a generic `validation_failed`.
 */
export const validateUserInfo =
  (getPayload: () => BasePayload): ValidateUserInfo =>
  async (data) => {
    const email =
      typeof data.user.email === 'string' ? data.user.email : undefined
    if (!email) return

    const { action } = data.source

    if (action === 'create-user') {
      const ownerId = await getClaimOwner(email, getPayload())
      if (ownerId !== undefined) {
        // Only a provider's sign-in emails the address why it was refused;
        // the email sign-up already tells it.
        if (data.source.method === 'oauth') {
          await sendHeldAddressNotice(getPayload(), email).catch(
            (error: unknown) => {
              getPayload().logger.error({
                err: error,
                msg: 'Failed to mail the address of a refused provider sign-in',
              })
            },
          )
        }
        return {
          error: CLAIMED_ELSEWHERE_ERROR,
          errorDescription: CLAIMED_ELSEWHERE_MESSAGE,
        }
      }
      return
    }

    if (action === 'link-account' || action === 'sign-in') {
      const targetUserId = data.user.id
      if (targetUserId === undefined || targetUserId === null) return

      const holderId = await getClaimOwner(email, getPayload())
      // A member who connects a provider takes the place of the unfinished
      // account the provider made for that address.
      const takenOver =
        action === 'link-account' &&
        holderId !== undefined &&
        String(holderId) !== String(targetUserId) &&
        data.user.emailVerified === true &&
        (await deleteUnfinishedAccount(getPayload(), holderId))
      const ownerId = takenOver ? undefined : holderId

      if (ownerId !== undefined && String(ownerId) !== String(targetUserId)) {
        return {
          error: CLAIMED_ELSEWHERE_ERROR,
          errorDescription: CLAIMED_ELSEWHERE_MESSAGE,
        }
      }

      if (
        action === 'link-account' &&
        ownerId === undefined &&
        data.user.emailVerified === true
      ) {
        await recordLinkedEmailClaim(email, String(targetUserId), getPayload())
      }
    }
    return
  }
