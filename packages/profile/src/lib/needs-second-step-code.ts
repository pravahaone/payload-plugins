/**
 * Returns whether a sensitive change (closing the account, turning two-step
 * off) asks the account for a second-step code: two-step is on by an
 * authenticator app, or by the emailed code alone. An account whose second
 * step is its passkey has no code to give.
 */
export const needsSecondStepCode = ({
  app,
  passkey,
  twoFactorEnabled,
}: {
  /** Whether the account has a confirmed authenticator app. */
  app: boolean
  /** Whether the account has a passkey. */
  passkey: boolean
  twoFactorEnabled: boolean
}): boolean => twoFactorEnabled && (app || !passkey)
