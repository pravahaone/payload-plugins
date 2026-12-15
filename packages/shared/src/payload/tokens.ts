import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Returns a new bearer token, for a link that acts without a session: 32
 * bytes from a CSPRNG, base64url so it survives a URL, a query string and a
 * mail client's link rewriter without escaping. Holding the string is the
 * authorization, so a token is never derived from anything (an address, an
 * id, a hash of either).
 */
export const createToken = (): string => randomBytes(32).toString('base64url')

/**
 * Returns what is stored for a bearer token: its SHA-256, hex. A copy of
 * the database then holds no working link; a presented token is hashed and
 * looked up. A plain hash is enough for 256 random bits.
 */
export const hashToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex')

/**
 * Returns whether a presented secret (a token, a signed tag, a header) is
 * the one expected, compared in constant time, so the answer takes as long
 * however much of it matches.
 */
export const isSecretEqual = (given: string, expected: string): boolean => {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

/**
 * How long a confirmation link stays valid. Two days rather than an hour:
 * people read personal mail in the evening or at the weekend, and a short
 * expiry mostly produces dead links; the worst case for a leaked token here
 * is small.
 */
const CONFIRMATION_TTL_MS = 1000 * 60 * 60 * 48

/** Returns when a confirmation link made now expires, as an ISO instant. */
export const getConfirmationExpiry = (): string =>
  new Date(Date.now() + CONFIRMATION_TTL_MS).toISOString()
