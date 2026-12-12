import type { BetterAuthOptions } from 'better-auth'

import type { BasePayload } from 'payload'

import { releaseExpiredAddressClaim } from '../account/address-claim'
import type { ResolvedProfileOptions } from '../options'
import { blockMemorializedSignIn } from './block-memorialized-sign-in'
import { defaultTimezoneForSignup } from './default-timezone'
import { enrichProfileOnAccountLink } from './enrich-profile-on-account-link'
import { reconcileLocaleOnSignIn } from './reconcile-locale-on-sign-in'
import { signUpNameFallback } from './sign-up-name'
import {
  tagLinkedEmailProvider,
  untagLinkedEmailProvider,
} from './tag-linked-email-provider'
import {
  stampTermsAcceptance,
  type TermsVersionSource,
} from './terms-acceptance'
import { cancelResetOnSignIn } from './two-factor-reset'
import { refuseSingleFactorSignIn } from './two-factor-sign-in'

/** What the Better Auth options need at run time. */
export type AuthDeps = {
  /** Where the current terms version comes from, for stamping at signup. */
  currentTermsVersion: TermsVersionSource
  /** The Payload instance; throws until Payload has initialized. */
  getPayload: () => BasePayload
  /** The plugin's resolved options, which the auth options are built from. */
  options: ResolvedProfileOptions
}

/** An `accounts` row as Better Auth hands it to a hook. */
type AccountRow = Parameters<typeof tagLinkedEmailProvider>[0]

/**
 * The fields of a user a create hook reads, all optional: the hook sees
 * whatever the sign-up carried.
 */
type SignupData = {
  email?: unknown
  timezone?: unknown
}

/**
 * Returns Better Auth's database hooks: what a sign-up, a sign-in and a
 * linked account write besides the row itself.
 */
export const authDatabaseHooks = ({
  currentTermsVersion,
  getPayload,
  options,
}: AuthDeps) =>
  ({
    account: {
      create: {
        // A profile may hold several accounts of one provider; a different
        // profile's address is refused earlier, by `user.validateUserInfo`.
        after: async (account: unknown) => {
          await enrichProfileOnAccountLink(account as AccountRow, getPayload())
          await tagLinkedEmailProvider(account as AccountRow, getPayload())
        },
      },
      delete: {
        after: async (account: unknown) => {
          await untagLinkedEmailProvider(account as AccountRow, getPayload())
        },
      },
      // A repeat social sign-in updates the row it matched rather than
      // creating one, with that sign-in's id token.
      update: {
        after: async (account: unknown) => {
          await enrichProfileOnAccountLink(account as AccountRow, getPayload())
          await tagLinkedEmailProvider(account as AccountRow, getPayload())
        },
      },
    },
    session: {
      create: {
        before: async (
          session: unknown,
          route: Parameters<typeof refuseSingleFactorSignIn>[1],
        ) => {
          if ((await blockMemorializedSignIn(session, getPayload())) === false)
            return false
          await refuseSingleFactorSignIn(session, route, {
            getPayload,
            options,
          })
          await cancelResetOnSignIn(session, route?.path, getPayload())
          await reconcileLocaleOnSignIn(session, getPayload())
          return undefined
        },
      },
    },
    user: {
      create: {
        before: async (
          user: unknown,
          route?: null | { headers?: Headers; path?: string },
        ) => {
          const data = (user ?? {}) as SignupData
          // A closed account still holds its address in the unique index;
          // one past its recovery window gives it up. Never blocks a signup.
          try {
            if (typeof data.email === 'string') {
              await releaseExpiredAddressClaim({
                email: data.email,
                payload: getPayload(),
              })
            }
          } catch {
            // The insert reports the conflict itself.
          }

          // The email sign-up and a link sent with the tick are refused
          // without it (`refuseMagicLinkForUnknownAddress`); an account a
          // provider made accepts nothing, and the terms prompt asks it.
          const terms =
            route?.path === '/sign-up/email' ||
            route?.path === '/magic-link/verify'
              ? await stampTermsAcceptance(
                  getPayload(),
                  currentTermsVersion,
                  route.headers,
                )
              : undefined
          const timezone = data.timezone
            ? undefined
            : defaultTimezoneForSignup(options)
          const name = signUpNameFallback(user)

          return {
            data: {
              ...terms?.data,
              ...(name ? { name } : {}),
              ...(timezone ? { timezone } : {}),
            },
          }
        },
      },
    },
  }) satisfies BetterAuthOptions['databaseHooks']
