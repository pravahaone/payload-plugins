/**
 * Whether a person may add a second factor or register a passkey. The email
 * must be verified, or an attacker could squat an address and bind their own
 * credential before its owner arrives (the hijack Better Auth's
 * `requireLocalEmailVerified` blocks for linking). And there must be a first
 * factor that is not the mailbox: magic link and email OTP prove only what
 * recovery proves, so enrolling on them would turn brief mailbox access into
 * lasting access. A password, a social account or a passkey counts. Nobody is
 * stranded while both passwordless plugins refuse sign-up (`disableSignUp`);
 * allowing it reopens that dead end.
 */

/** Better Auth's provider id for a password ("credential") account. */
const PASSWORD_PROVIDER = 'credential'

export type LinkedAccount = { providerId?: string | null }

export type EnrollmentEligibility = {
  /** Whether a second factor or passkey may be enrolled right now. */
  canEnroll: boolean
  hasPasskey: boolean
  hasPassword: boolean
  hasSocial: boolean
  /** Machine-readable reason, for choosing what the UI should say. */
  reason: 'eligible' | 'email-unverified' | 'no-first-factor'
}

export const getEnrollmentEligibility = ({
  accounts,
  emailVerified,
  passkeyCount,
}: {
  accounts: LinkedAccount[]
  emailVerified: boolean
  passkeyCount: number
}): EnrollmentEligibility => {
  const hasPassword = accounts.some(
    (account) => account.providerId === PASSWORD_PROVIDER,
  )

  // Anything but the password provider, not a list, so a new provider
  // counts without anyone extending one.
  const hasSocial = accounts.some(
    (account) =>
      Boolean(account.providerId) && account.providerId !== PASSWORD_PROVIDER,
  )

  const hasPasskey = passkeyCount > 0
  const hasFirstFactor = hasPassword || hasSocial || hasPasskey

  const reason: EnrollmentEligibility['reason'] = !emailVerified
    ? 'email-unverified'
    : !hasFirstFactor
      ? 'no-first-factor'
      : 'eligible'

  return {
    canEnroll: reason === 'eligible',
    hasPasskey,
    hasPassword,
    hasSocial,
    reason,
  }
}
