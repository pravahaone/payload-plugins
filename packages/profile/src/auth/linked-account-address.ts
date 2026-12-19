import { createAuthMiddleware } from 'better-auth/api'

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * Returns Better Auth middleware that answers `/account-info` with the
 * address the provider gave the link. It is not dead code: keep it while
 * the three things below hold.
 *
 * - The account page's linked-accounts card, better-auth-ui's, asks
 *   `/account-info` once for each provider link and shows the `user.email`
 *   of the answer as that link's address.
 * - Better Auth builds that `user` with the provider's `mapProfileToUser`.
 *   Ours (`mapGoogleProfileToUser`, `mapAppleProfileToUser`) answer the
 *   account's primary address where the provider's address is another
 *   address of the same account, so that a sign-in finds the account.
 * - An account can hold two links to one provider, as after a merge. The
 *   card would show both under the one primary address.
 *
 * `data.email` of the same answer is the address the provider itself gave,
 * so it is put in `user.email`. The integration test "the address the
 * account page names a provider link by" fails without this.
 */
export const nameLinkedAccountAddress = () =>
  createAuthMiddleware(async (ctx) => {
    if (ctx.path !== '/account-info') return
    const answer: unknown = ctx.context.returned
    if (!isRecord(answer) || !isRecord(answer.user) || !isRecord(answer.data)) {
      return
    }
    const given = answer.data.email
    if (typeof given !== 'string' || !given) return
    return ctx.json({ ...answer, user: { ...answer.user, email: given } })
  })
