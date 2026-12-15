/**
 * Returns whether an account has both its given and family names: a member's
 * own stay or registration needs them, since the check-in desk, the house and
 * the emails name the guest by them, and sign-up may not ask for them.
 */
export const hasNamesOnFile = (user: unknown): boolean => {
  const { familyName, givenName } = (user ?? {}) as {
    familyName?: null | string
    givenName?: null | string
  }
  return Boolean(givenName?.trim() && familyName?.trim())
}
