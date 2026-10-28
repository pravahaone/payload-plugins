import type { BasePayload } from 'payload'

import { findClaimPrimaryEmail } from '../account/email-claim'

/**
 * Returns, for a provider's `mapProfileToUser`, the profile's primary address
 * in place of a provider-verified address that is its verified secondary, so
 * Better Auth, which matches an unlinked sign-in on `users.email` alone, links
 * it rather than creating a profile `validateUserInfo` refuses. The mailbox is
 * proved twice, the trust `account.accountLinking` in `better-auth.config.ts`
 * gives a primary, and a claim has one owner. An address the provider does not
 * verify is left alone: trusting it is the takeover `trustedProviders` there
 * refuses. The link is silent, as for a primary; the cost is one indexed lookup
 * on every social sign-in.
 */
export const mapVerifiedEmailToClaimPrimary = async (
  email: string | null | undefined,
  emailVerified: boolean,
  payload: BasePayload,
): Promise<{ email?: string }> => {
  if (!emailVerified || !email) return {}

  const incomingEmail = email.toLowerCase()
  const primaryEmail = await findClaimPrimaryEmail(incomingEmail, payload)

  if (!primaryEmail || primaryEmail === incomingEmail) return {}

  return { email: primaryEmail }
}
