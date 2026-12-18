/** Better Auth's provider id for a password ("credential") account. */
const PASSWORD_PROVIDER = 'credential'

export type LinkedAccount = { providerId?: string | null }

export type EnrollmentEligibility = {
  /** Whether a passkey may be added right now, on a site that has passkeys on. */
  canAddPasskey: boolean
  /** Whether a second factor or passkey may be enrolled right now. */
  canEnroll: boolean
  hasPasskey: boolean
  hasPassword: boolean
  hasSocial: boolean
  /** Machine-readable reason, for choosing what the UI should say. */
  reason: 'eligible' | 'email-unverified'
}

/**
 * Returns whether a person may add a second factor or register a passkey:
 * only once the email is verified, or someone could claim an address and
 * bind their own credential before its owner arrives (what Better Auth's
 * `requireLocalEmailVerified` stops for linking). No password is needed: an
 * account made by an emailed link may add a passkey or an app, which then
 * closes the mailbox route to it. Given the site's `signIn` options, a
 * password or passkey of a way that is off is not counted, and no passkey
 * may be added.
 */
export const getEnrollmentEligibility = ({
  accounts,
  emailVerified,
  passkeyCount,
  signIn = {},
}: {
  accounts: LinkedAccount[]
  emailVerified: boolean
  passkeyCount: number
  signIn?: { passkey?: boolean; password?: boolean }
}): EnrollmentEligibility => {
  const { passkey = true, password = true } = signIn
  const hasPassword =
    password &&
    accounts.some((account) => account.providerId === PASSWORD_PROVIDER)

  // Anything but the password provider, not a list, so a new provider
  // counts without anyone extending one.
  const hasSocial = accounts.some(
    (account) =>
      Boolean(account.providerId) && account.providerId !== PASSWORD_PROVIDER,
  )

  const reason: EnrollmentEligibility['reason'] = emailVerified
    ? 'eligible'
    : 'email-unverified'

  return {
    canAddPasskey: passkey && reason === 'eligible',
    canEnroll: reason === 'eligible',
    hasPasskey: passkey && passkeyCount > 0,
    hasPassword,
    hasSocial,
    reason,
  }
}
