/**
 * Returns the donor a letter names: the account's name, `null` when it has
 * none, and its primary address, else its first, else `null`.
 */
export const getLetterDonor = <Address extends { isPrimary?: boolean | null }>(
  user:
    | null
    | undefined
    | { addresses?: null | readonly Address[]; name?: null | string },
): { address: Address | null; name: null | string } => ({
  address:
    user?.addresses?.find((address) => address.isPrimary) ??
    user?.addresses?.[0] ??
    null,
  name: user?.name || null,
})
