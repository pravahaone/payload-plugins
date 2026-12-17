import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js'

/**
 * The pixel size asked of Gravatar: enough for a small round avatar on a
 * high-density screen.
 */
const GRAVATAR_SIZE = 128

/**
 * Returns the Gravatar for an email, the avatar of a member who signed in
 * without a provider's photo, or nothing without an email. The address is
 * hashed as Gravatar's docs say (trimmed, lower-cased, SHA-256), synchronously,
 * since every caller is a render. `d=404` makes an address with no Gravatar
 * fail to load, so the avatar falls through to the generated one on its own.
 */
export const buildGravatarUrl = (
  email: string | null | undefined,
): string | undefined => {
  const normalized = email?.trim().toLowerCase()
  if (!normalized) return undefined

  const hash = bytesToHex(sha256(utf8ToBytes(normalized)))
  return `https://www.gravatar.com/avatar/${hash}?d=404&s=${GRAVATAR_SIZE}`
}
