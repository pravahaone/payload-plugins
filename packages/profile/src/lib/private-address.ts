/**
 * The domains Apple issues a relay address on, for a member who keeps their
 * address private when signing in with Apple. An `icloud.com` address is a
 * person's own and is never one of these.
 */
export const PRIVATE_RELAY_DOMAINS = [
  'privaterelay.appleid.com',
  'private.icloud.com',
] as const

/** Returns whether an address is on one of Apple's relay domains. */
export const isPrivateRelayAddress = (address: string): boolean => {
  const domain = address.slice(address.lastIndexOf('@') + 1).toLowerCase()
  return PRIVATE_RELAY_DOMAINS.some((relay) => relay === domain)
}

/**
 * Returns whether the member keeps the address Apple names private. Apple's
 * `is_private_email` claim decides, as a Boolean or as the text Apple may
 * send it as; a token without the claim falls back to the address's domain.
 */
export const isKeptPrivate = (claim: unknown, address: string): boolean => {
  if (claim === true || claim === 'true') return true
  if (claim === false || claim === 'false') return false
  return isPrivateRelayAddress(address)
}
