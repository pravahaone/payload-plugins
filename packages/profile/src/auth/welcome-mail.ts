import type { BasePayload } from 'payload'

import { formatMessage } from '@pravahaone/payload-messaging/email'
import { deliverEmail } from '@pravahaone/payload-messaging/server'

import { getOptionalSteps } from '../account/get-optional-steps'
import { resolveEmailLocale } from '../email/email-locale'
import {
  renderWelcomeEmail,
  type WelcomeEmailProps,
} from '../email/welcome-email'
import { getSiteOrigin } from '../lib/site-origin'
import { getProfileMessages } from '../messages'
import { getProfileOptions } from '../options'
import type { User } from '../types'
import { runTaskAfterResponse } from './auth-mail'

/** How a member joined, as the welcome mail names it. */
export type JoinedWay = WelcomeEmailProps['joined']

/** The route a Better Auth database hook ran in, as far as it is read here. */
export type WelcomeRoute =
  | null
  | undefined
  | { body?: unknown; params?: unknown; path?: string }

/**
 * Returns whether a route signs a person in and can confirm their address
 * by doing so: an emailed link, an emailed code, a provider's callback or
 * its id token.
 */
export const isSignInRoute = (
  route: WelcomeRoute,
): route is NonNullable<WelcomeRoute> =>
  route?.path === '/magic-link/verify' ||
  route?.path === '/sign-in/email-otp' ||
  route?.path === '/sign-in/social' ||
  Boolean(route?.path?.startsWith('/callback/'))

/**
 * Returns the way a sign-in route joins an account that has no password: by
 * an emailed link, or by the provider of the callback or of the id token.
 * Undefined for a route or a provider the welcome mail has no words for.
 */
export const getJoinedWay = (route: WelcomeRoute): JoinedWay | undefined => {
  if (route?.path === '/magic-link/verify') return 'link'
  const provider =
    route?.path === '/sign-in/social'
      ? (route.body as { provider?: unknown } | undefined)?.provider
      : route?.path?.startsWith('/callback/')
        ? (route.params as { id?: unknown } | undefined)?.id
        : undefined
  return provider === 'apple' || provider === 'google' ? provider : undefined
}

/**
 * Returns whether the member keeps the address the account is known by
 * private: the mark `tagLinkedEmailProvider` left on that address's row.
 */
const isPrivateAddress = (user: Pick<User, 'email' | 'emails'>): boolean =>
  Boolean(
    user.emails?.find((row) => row.address === user.email)?.isPrivateRelay,
  )

/** Returns the text a page's message key names, from the plugin's catalogue. */
const getPageMessage = async (locale: string, key: string): Promise<string> => {
  let node: unknown = await getProfileMessages(locale)
  for (const part of key.split('.')) {
    node = (node as Record<string, unknown> | undefined)?.[part]
  }
  return typeof node === 'string' ? node : ''
}

/**
 * Sends a new member the welcome mail, once their address is confirmed: how
 * they joined, the other ways to sign in (one that works at once, or one
 * that works once it is connected or added), and the first open optional
 * step as `getOptionalSteps` answers it. A member with a password joined
 * with it; any other joined the way `via` names. Sends nothing for an account
 * whose address is not confirmed, one that has not finished joining, or one
 * whose way has no words.
 */
export const sendWelcomeMail = async (
  payload: BasePayload,
  { userId, via }: { userId: number | string; via?: JoinedWay },
): Promise<void> => {
  const user = (await payload.findOne({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    select: {
      email: true,
      emails: true,
      emailVerified: true,
      joinUnfinished: true,
      preferredLocale: true,
    },
    where: { id: { equals: userId } },
  })) as null | Pick<
    User,
    'email' | 'emails' | 'emailVerified' | 'joinUnfinished' | 'preferredLocale'
  >
  if (!user?.email || !user.emailVerified || user.joinUnfinished) return

  const locale = resolveEmailLocale(payload, {
    preferred: user.preferredLocale,
  })
  const [accounts, steps] = await Promise.all([
    payload.find({
      collection: 'accounts',
      depth: 0,
      limit: 0,
      overrideAccess: true,
      pagination: false,
      select: { providerId: true },
      where: { user: { equals: userId } },
    }),
    getOptionalSteps(payload, { locale, userId }),
  ])
  const linked = new Set<unknown>([
    via,
    ...accounts.docs.map((account) => account.providerId),
  ])
  const joined = linked.has('credential') ? 'password' : via
  if (!joined) return
  const { signIn, social } = getProfileOptions(payload)
  const privateAddress = isPrivateAddress(user)
  const otherWays: WelcomeEmailProps['otherWays'] = [
    // A link or a code reaches any confirmed address; the member who joined
    // by a link has it already.
    ...(joined !== 'link' &&
    !privateAddress &&
    // Its one sentence names both the link and the code.
    signIn.emailLink &&
    signIn.emailCode
      ? (['mail'] as const)
      : []),
    ...(social.google && !linked.has('google') ? (['google'] as const) : []),
    ...(social.apple && !linked.has('apple') ? (['apple'] as const) : []),
    ...(!signIn.passkey || steps?.eligibility.hasPasskey
      ? []
      : (['passkey'] as const)),
    ...(!signIn.password || linked.has('credential')
      ? []
      : (['password'] as const)),
  ]

  const site = getSiteOrigin(payload)
  const open = steps?.steps.filter((step) => !step.complete).length ?? 0
  const rendered = await renderWelcomeEmail(payload, {
    accountUrl: `${site}/${locale}/account`,
    checklist:
      open > 0
        ? {
            href: `${site}/${locale}/account#account-checklist`,
            label: formatMessage(
              locale,
              await getPageMessage(
                locale,
                'profile.nudges.reminder.steps.description',
              ),
              { count: open },
            ),
          }
        : null,
    email: user.email,
    firstOpen: steps?.firstOpen
      ? {
          href: `${site}${steps.firstOpen.href}`,
          label: await getPageMessage(locale, steps.firstOpen.actionLabel),
        }
      : null,
    joined,
    locale,
    otherWays,
    privateAddress,
  })
  await deliverEmail(payload, { to: user.email, ...rendered })
}

/**
 * Queues the welcome mail for after the response, so a sign-up does not wait
 * for it; a failure is logged and the sign-up stands. An account is welcomed
 * once: the first call leaves a mark in `payload.kv`, and a later one for
 * the same account sends nothing.
 */
export const queueWelcomeMail = (
  payload: BasePayload,
  welcome: Parameters<typeof sendWelcomeMail>[1],
): Promise<void> =>
  runTaskAfterResponse(payload, async () => {
    const key = `profile:welcomed:${welcome.userId}`
    if (await payload.kv.get(key)) return
    await payload.kv.set(key, { at: Date.now() })
    await sendWelcomeMail(payload, welcome)
  })
