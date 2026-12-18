import type { BasePayload } from 'payload'

import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { getStrongSecondSteps } from '../auth/second-step'
import {
  getEnrollmentEligibility,
  type LinkedAccount,
} from '../lib/enrollment-eligibility'
import {
  buildOptionalSteps,
  type OptionalStepsAnswer,
} from '../lib/profile-enrichment'
import { getProfileOptions } from '../options'
import type { User } from '../types'

/**
 * Returns a member's optional steps, read on the server from the account,
 * its linked sign-ins and its passkeys: the rows in order, each with whether
 * it is done and where to act, and the first open one. Links are written
 * for `locale`, else the app's default. Returns undefined for an account that
 * does not exist.
 */
export const getOptionalSteps = async (
  payload: BasePayload,
  { locale, userId }: { locale?: unknown; userId: number | string },
): Promise<OptionalStepsAnswer | undefined> => {
  const [user, accounts, passkeys] = await Promise.all([
    payload.findOne({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      where: { id: { equals: userId } },
    }) as Promise<null | User>,
    payload.find({
      collection: 'accounts',
      depth: 0,
      limit: 0,
      overrideAccess: true,
      pagination: false,
      select: { providerId: true },
      where: { user: { equals: userId } },
    }),
    payload.count({
      collection: 'passkeys',
      overrideAccess: true,
      where: { user: { equals: userId } },
    }),
  ])
  if (!user) return undefined
  // A confirmed app is the stronger second step, as the me endpoint answers.
  const member: User & { authenticatorApp: boolean } = {
    ...user,
    authenticatorApp: user.twoFactorEnabled
      ? (await getStrongSecondSteps(payload, userId)).app
      : false,
  }

  const eligibility = getEnrollmentEligibility({
    accounts: accounts.docs as LinkedAccount[],
    emailVerified: Boolean(user.emailVerified),
    passkeyCount: passkeys.totalDocs,
    signIn: getProfileOptions(payload).signIn,
  })
  return {
    eligibility,
    ...buildOptionalSteps(
      { eligibility, modules: {}, user: member },
      isSiteLocale(payload, locale) ? locale : getDefaultLocale(payload),
    ),
  }
}
