import type { BetterAuthOptions } from 'better-auth'

import type { BasePayload } from 'payload'

import { releaseExpiredAddressClaim } from '../account/address-claim'
import type { ResolvedProfileOptions } from '../options'
import { blockMemorializedSignIn } from './block-memorialized-sign-in'
import {
  getSignUpLocale,
  setTermsAcceptance,
  type TermsVersionSource,
} from './build-terms-acceptance'
import { getSignupDefaultTimezone } from './default-timezone'
import { enrichProfileOnAccountLink } from './enrich-profile-on-account-link'
import { isProviderRoute } from './joining'
import { reconcileLocaleOnSignIn } from './reconcile-locale-on-sign-in'
import { getSignUpNameFallback } from './sign-up-name'
import {
  tagLinkedEmailProvider,
  untagLinkedEmailProvider,
} from './tag-linked-email-provider'
import { cancelResetOnSignIn } from './two-factor-reset'
import { assertNoSingleFactorSignIn } from './two-factor-sign-in'
import {
  getJoinedWay,
  isSignInRoute,
  queueWelcomeMail,
  type WelcomeRoute,
} from './welcome-mail'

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
  preferredLocale?: unknown
  timezone?: unknown
}

/** The sign-in requests that are confirming an address not yet confirmed. */
const confirming = new WeakSet<object>()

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
          route: Parameters<typeof assertNoSingleFactorSignIn>[1],
        ) => {
          if ((await blockMemorializedSignIn(session, getPayload())) === false)
            return false
          await assertNoSingleFactorSignIn(session, route, {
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
        // An account made by an emailed link, its address confirmed by
        // it, is welcomed at once; one made with a password is welcomed
        // when its address is confirmed, and one a provider made when its
        // owner finishes joining.
        after: async (user: unknown, route?: WelcomeRoute) => {
          const created = user as {
            emailVerified?: boolean
            id: number | string
            joinUnfinished?: boolean
          }
          if (created.joinUnfinished) return
          if (!created.emailVerified || !isSignInRoute(route)) return
          await queueWelcomeMail(getPayload(), {
            userId: created.id,
            via: getJoinedWay(route),
          })
        },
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

          // The email sign-up and a link sent with the terms checkbox are
          // refused without it (`assertTermsAccepted`); an account a provider
          // made has accepted nothing, so it is unfinished until its owner
          // does (`joiningPlugin`).
          const terms =
            route?.path === '/sign-up/email' ||
            route?.path === '/magic-link/verify'
              ? await setTermsAcceptance(
                  getPayload(),
                  currentTermsVersion,
                  route.headers,
                )
              : undefined
          const timezone = data.timezone
            ? undefined
            : getSignupDefaultTimezone(options)
          // The language of the account's mail: the page's, where the
          // sign-up names none.
          const preferredLocale = data.preferredLocale
            ? undefined
            : getSignUpLocale(getPayload(), route?.headers)
          const name = getSignUpNameFallback(user)

          return {
            data: {
              ...terms?.data,
              ...(isProviderRoute(route) ? { joinUnfinished: true } : {}),
              ...(name ? { name } : {}),
              ...(preferredLocale ? { preferredLocale } : {}),
              ...(timezone ? { timezone } : {}),
            },
          }
        },
      },
      // A sign-in by an emailed link or code, or with a provider, confirms
      // an address not yet confirmed, and only then writes it as confirmed:
      // the member is welcomed then. The verification link and code have
      // their own hooks.
      update: {
        after: async (user: unknown, route?: WelcomeRoute) => {
          if (!route || !confirming.delete(route)) return
          await queueWelcomeMail(getPayload(), {
            userId: (user as { id: number | string }).id,
            via: getJoinedWay(route),
          })
        },
        before: (user: unknown, route?: WelcomeRoute) => {
          const confirmed = (user as { emailVerified?: unknown } | null)
            ?.emailVerified
          if (route && confirmed === true && isSignInRoute(route)) {
            confirming.add(route)
          }
          return Promise.resolve()
        },
      },
    },
  }) satisfies BetterAuthOptions['databaseHooks']
