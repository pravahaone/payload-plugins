import { decodeJwt, type JWTPayload } from 'jose'

/**
 * Returns a token's claims, read without verifying it: only for a token Better
 * Auth has verified already or verifies when it is used, never to decide what
 * anyone may do. Nothing when the token is not a JWT.
 */
export const decodeUnverifiedClaims = (
  token: string,
): JWTPayload | undefined => {
  try {
    return decodeJwt(token)
  } catch {
    return undefined
  }
}
