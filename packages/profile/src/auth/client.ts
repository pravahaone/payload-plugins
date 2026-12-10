'use client'

// Passkey's client ships in its own package, as its server plugin does.
import { passkeyClient } from '@better-auth/passkey/client'
import {
  emailOTPClient,
  inferAdditionalFields,
  lastLoginMethodClient,
  magicLinkClient,
  twoFactorClient,
} from 'better-auth/client/plugins'
import { createAuthClient } from 'better-auth/react'
// Lets the declarations name zod's types that Better Auth's carry (TS2883).
import type {} from 'zod/v4/core'

import { requestLanguage } from '@pravahaone/shared'

import { USER_ADDITIONAL_FIELDS } from '../lib/additional-fields'

// The server words its errors in the page's language, `Content-Language`.
const sendLanguage = (headers: Headers) => {
  const language = requestLanguage()
  if (!language) return
  headers.set('Accept-Language', language)
  headers.set('Content-Language', language)
}

/**
 * Better Auth's React client for the app's own pages. It calls the origin
 * the page is on, one the server trusts, so nothing is inlined at build; the
 * proxy never prefixes `/api`.
 */
export const authClient = createAuthClient({
  baseURL: typeof window === 'undefined' ? undefined : window.location.origin,
  fetchOptions: { onRequest: ({ headers }) => sendLanguage(headers) },
  // Each server plugin the app calls needs its client here: without
  // `twoFactorClient`, a sign-in awaiting its code reads as signed out.
  plugins: [
    // Type-only: lets `signUp.email` take the shared fields (`input: false`
    // ones excepted) without importing the server's types into the client.
    inferAdditionalFields({ user: USER_ADDITIONAL_FIELDS }),
    twoFactorClient(),
    magicLinkClient(),
    emailOTPClient(),
    passkeyClient(),
    lastLoginMethodClient(),
  ],
})

/** Better Auth's sign-out, and the session it holds as a React hook. */
export const { signOut, useSession } = authClient
