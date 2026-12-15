import type { BasePayload } from 'payload'

import type { createAuth } from './better-auth.config'

/**
 * The live Better Auth instance, attached to Payload by `betterAuthPlugin` at
 * init.
 */
export type Auth = ReturnType<typeof createAuth>

/**
 * Returns the instance the adapter plugin built in `onInit`, rather than a
 * fresh one per request: one set of hooks, one cache, one place to look.
 */
export const getAuth = (payload: BasePayload): Auth => {
  const auth = (payload as BasePayload & { betterAuth?: Auth }).betterAuth
  if (!auth) {
    throw new Error(
      'Better Auth has not initialized; profilePlugin() must be installed, not disabled, and Payload ready.',
    )
  }
  return auth
}
