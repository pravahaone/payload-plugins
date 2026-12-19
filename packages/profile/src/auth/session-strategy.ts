import { betterAuthStrategy } from '@delmaredigital/payload-better-auth'

import type { AuthStrategy } from 'payload'

/**
 * Returns an auth strategy that reads Better Auth's session only from the
 * origins Payload's own cookie answers (`config.csrf`): a request whose
 * `Origin` names another reads as signed out, so a page on a sibling subdomain
 * cannot act with a member's cookie. Unlike Payload's rule, a request with no
 * `Origin` passes, since a browser sends one with every write and none on a
 * link followed from another site, which the `Sec-Fetch-Site` fallback would
 * sign out. An empty `csrf` enforces nothing, as Payload's does not.
 *
 * An account a provider made is no user to Payload until its owner has
 * accepted the terms (`joiningPlugin`): no collection, endpoint or panel
 * page sees it.
 */
export const sessionStrategy = (
  strategy: AuthStrategy = betterAuthStrategy(),
): AuthStrategy => ({
  ...strategy,
  authenticate: async (args) => {
    const origin = args.headers.get('Origin')
    const { csrf } = args.payload.config
    if (origin && csrf.length > 0 && !csrf.includes(origin)) {
      return { user: null }
    }
    const answer = await strategy.authenticate(args)
    return (answer.user as null | { joinUnfinished?: boolean | null })
      ?.joinUnfinished
      ? { user: null }
      : answer
  },
})
