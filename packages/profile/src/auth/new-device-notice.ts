import { createHash } from 'node:crypto'
import type { BetterAuthPlugin } from 'better-auth'
import { createAuthMiddleware } from 'better-auth/api'
import Bowser from 'bowser'

import type { BasePayload } from 'payload'

import {
  formatMessage,
  type AppMessages,
} from '@pravahaone/payload-messaging/email'
import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import {
  formatDateTime,
  getFormattingLocale,
  getReaderTimezone,
  getSiteCountry,
} from '@pravahaone/shared'

import { resolveEmailLocale } from '../email/email-locale'
import { getProfileEmailMessages } from '../email/get-profile-email-messages'
import { getSiteOrigin } from '../lib/site-origin'
import { sendAuthMessage } from './auth-mail'
import { getCookieLifetimeSeconds } from './lifetimes'

/** How long a browser stays known after its last sign-in. */
const KNOWN_FOR_SECONDS = getCookieLifetimeSeconds('knownBrowser')

/**
 * An account younger than this is being set up, not taken over: its first
 * sign-ins (the verification link, a social sign-up) mark the browser known
 * and send nothing.
 */
const NEW_ACCOUNT_MS = 10 * 60 * 1000

/**
 * Sign-ins that prove the mailbox the notice would go to: a magic link, an
 * emailed code, the verification link's own sign-in. Telling that mailbox
 * that the mailbox was used adds nothing, so these mark the browser known
 * and send nothing.
 */
const MAILBOX_PATHS = new Set([
  '/magic-link/verify',
  '/sign-in/email-otp',
  '/verify-email',
])

/** Returns the cookie that marks this browser as known for one account. */
const cookieFor = (userId: string) =>
  `known-device.${createHash('sha256').update(userId).digest('hex').slice(0, 16)}`

type SessionUser = {
  createdAt?: Date | string
  id: string
  joinUnfinished?: boolean | null
}

/**
 * Mails an account's owner when it is signed in from a browser it has not
 * been signed in from before. A notice, not a control: nothing is refused.
 *
 * A browser is known by a signed cookie per account, set at every sign-in
 * and good for `KNOWN_FOR_SECONDS`; the shape is Better Auth's own
 * trust-device cookie (`twoFactor`), without its server-side record, since
 * nothing is granted by it. A sign-in without the cookie is new: the owner
 * is told when, on what browser and system, and from what network address,
 * with the way to take the account back (a password reset, which signs out
 * every device).
 *
 * It runs after every endpoint and acts only where a session was made
 * (`ctx.context.newSession`). Registered after `twoFactor`, whose hook
 * withdraws the session of a sign-in that still owes its code, so a
 * sign-in is noticed once, when the code is given. A rotated session (the
 * first TOTP verify makes one) comes from a browser that already has the
 * cookie. The cost: a member who clears cookies or signs in from a private
 * window hears about it each time.
 */
export const newDeviceNoticePlugin = ({
  getPayload,
}: {
  getPayload: () => BasePayload
}): BetterAuthPlugin => ({
  id: 'pravaha-new-device-notice',
  hooks: {
    after: [
      {
        matcher: () => true,
        handler: createAuthMiddleware(async (ctx) => {
          const made = ctx.context.newSession
          if (!made) return

          const user = made.user as SessionUser
          const cookie = ctx.context.createAuthCookie(cookieFor(user.id), {
            maxAge: KNOWN_FOR_SECONDS,
          })
          const known =
            (await ctx.getSignedCookie(cookie.name, ctx.context.secret)) ===
            user.id
          await ctx.setSignedCookie(
            cookie.name,
            user.id,
            ctx.context.secret,
            cookie.attributes,
          )
          if (known || MAILBOX_PATHS.has(ctx.path ?? '')) return
          // An account that has not finished joining gets no mail.
          if (user.joinUnfinished) return
          const createdAt = user.createdAt ? new Date(user.createdAt) : null
          if (createdAt && Date.now() - createdAt.getTime() < NEW_ACCOUNT_MS) {
            return
          }

          try {
            await sendNewDeviceNotice(getPayload(), {
              at: new Date(made.session.createdAt),
              ipAddress: made.session.ipAddress ?? undefined,
              userAgent: made.session.userAgent ?? undefined,
              userId: user.id,
            })
          } catch (error) {
            ctx.context.logger.error(
              'Failed to send the new-device notice',
              error,
            )
          }
        }),
      },
    ],
  },
})

/**
 * Returns the browser and system a stored user agent names, in the reader's
 * language ("Chrome on Windows"); the brand names stay as they are.
 */
export const describeDevice = (
  locale: string,
  userAgent: string | undefined,
  app?: AppMessages,
): string => {
  const strings = getProfileEmailMessages(locale, app).device
  if (!userAgent) return strings.unknown
  const parsed = Bowser.parse(userAgent)
  const browser = parsed.browser.name
  const os = parsed.os.name
  if (browser && os) {
    return formatMessage(locale, strings.browserOnOs, { browser, os })
  }
  return browser ?? os ?? strings.unknown
}

const sendNewDeviceNotice = async (
  payload: BasePayload,
  {
    at,
    ipAddress,
    userAgent,
    userId,
  }: {
    at: Date
    ipAddress?: string
    userAgent?: string
    userId: string
  },
): Promise<void> => {
  const user = (await payload.findByID({
    collection: 'users',
    depth: 0,
    id: userId,
    overrideAccess: true,
    select: {
      deviceTimezone: true,
      email: true,
      preferredLocale: true,
      timezone: true,
    },
  })) as {
    deviceTimezone?: null | string
    email?: null | string
    preferredLocale?: null | string
    timezone?: null | string
  }
  if (!user?.email) return

  const locale = resolveEmailLocale(payload, {
    preferred: user.preferredLocale,
  })
  // On the member's clock, else the app's, its zone named: a sign-in at an
  // hour they were asleep is the thing to notice.
  const when = formatDateTime(
    at.toISOString(),
    getFormattingLocale(locale, getSiteCountry(payload)),
    getReaderTimezone(payload, user),
  )

  await sendAuthMessage(payload, {
    email: user.email,
    kind: 'newSignIn',
    locale,
    url: `${getSiteOrigin(payload)}/${locale}/login/forgot-password`,
    values: {
      ...(ipAddress ? { address: ipAddress } : {}),
      device: describeDevice(
        locale,
        userAgent,
        getMessagingOptions(payload).messages,
      ),
      when,
    },
  })
}
