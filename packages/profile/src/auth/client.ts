'use client'

// Passkey's client ships in its own package, as its server plugin does.
import { passkeyClient } from '@better-auth/passkey/client'
import type { BetterAuthClientPlugin } from 'better-auth/client'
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
 * The session storage key set while a sign-in waits for the account's
 * passkey, which the second-step page reads.
 */
export const PASSKEY_STEP_KEY = 'pravaha.passkey-step'

/**
 * Remembers whether a password sign-in's answer names a passkey as the
 * account's second step: the library's challenge knows only codes.
 */
const passkeyStepClient = () =>
  ({
    id: 'pravaha-passkey-step',
    fetchPlugins: [
      {
        id: 'pravaha-passkey-step',
        name: 'pravaha-passkey-step',
        hooks: {
          onSuccess: ({ data }: { data: unknown }) => {
            const methods = (data as { twoFactorMethods?: unknown } | null)
              ?.twoFactorMethods
            if (!Array.isArray(methods)) return
            try {
              if (methods.includes('passkey')) {
                sessionStorage.setItem(PASSKEY_STEP_KEY, '1')
              } else {
                sessionStorage.removeItem(PASSKEY_STEP_KEY)
              }
            } catch {
              // Without storage the page shows the codes alone.
            }
          },
        },
      },
    ],
  }) satisfies BetterAuthClientPlugin

let newAppCode: null | string = null

/**
 * Sets the current authenticator-app code that setting up a new app sends
 * with the library's own request (`/two-factor/enable`), where the server
 * asks for it, when `twoFactor.mode` is `'mandatory'`; `null` clears it.
 */
export const armNewAppSetup = (code: null | string): void => {
  newAppCode = code
}

const newAppSetupClient = () =>
  ({
    id: 'pravaha-new-app-setup',
    fetchPlugins: [
      {
        id: 'pravaha-new-app-setup',
        name: 'pravaha-new-app-setup',
        init: (url: string, options?: { body?: unknown }) => {
          const body = options?.body
          return url.endsWith('/two-factor/enable') &&
            newAppCode &&
            typeof body === 'object' &&
            body !== null
            ? {
                options: { ...options, body: { ...body, code: newAppCode } },
                url,
              }
            : { options, url }
        },
      },
    ],
  }) satisfies BetterAuthClientPlugin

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
    passkeyStepClient(),
    newAppSetupClient(),
  ],
})

/** Better Auth's sign-out, and the session it holds as a React hook. */
export const { signOut, useSession } = authClient
