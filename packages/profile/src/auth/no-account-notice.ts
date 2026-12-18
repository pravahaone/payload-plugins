import { createHmac } from 'node:crypto'

import type { BasePayload } from 'payload'

import { deliverEmail } from '@pravahaone/payload-messaging/server'
import { getDefaultLocale, isSiteLocale } from '@pravahaone/shared/payload'

import { getEmailOwner, normalizeEmail } from '../account/user-emails'
import { renderNoAccountEmail } from '../email/no-account-email'
import { buildSignInPath, buildSignUpPath } from '../lib/get-auth-view-paths'
import { getSiteOrigin } from '../lib/site-origin'
import { getProfileOptions } from '../options'

/** How long an address that was written to is left alone. */
const DAY_MS = 24 * 60 * 60 * 1000

const BOT_CHECK_HEADER = 'x-captcha-response'

/** Returns whether a link request carries the tick, in the route's `metadata`. */
export const hasLinkTermsTick = (body: unknown): boolean =>
  (body as { metadata?: { acceptedTerms?: unknown } } | null | undefined)
    ?.metadata?.acceptedTerms === true

/**
 * Returns whether a request signs in and so needs no bot check token: a
 * link request without the terms tick, or one for a sign-in code. Where it
 * carries one, `signUpCaptcha` verifies it, and only then can it cause the
 * mail to an address with no account.
 */
export const isSignInMailRequest = (
  path: string | undefined,
  body: { type?: unknown } | null | undefined,
): boolean =>
  (path === '/sign-in/magic-link' && !hasLinkTermsTick(body)) ||
  (path === '/email-otp/send-verification-otp' && body?.type === 'sign-in')

/**
 * Returns whether a request carries a bot check token, which the captcha
 * plugin has verified by the time a hook runs: it refuses a wrong one.
 */
export const hasBotCheckToken = (request: Request | undefined): boolean =>
  Boolean(request?.headers.get(BOT_CHECK_HEADER))

/** Returns the language of the page a request came from, as it names it. */
export const getPageLanguage = (
  request: Request | undefined,
): string | undefined =>
  request?.headers.get('content-language')?.split(',')[0]?.trim() || undefined

/**
 * Returns the key-value store's key for the last mail to an address with no
 * account. No account's id exists to keep it by, so it is a keyed hash of
 * the address: the store holds nothing an address can be read from.
 */
export const buildNoAccountNoticeKey = (
  payload: BasePayload,
  address: string,
): string =>
  `profile:no-account:${createHmac('sha256', payload.secret).update(address).digest('hex')}`

/**
 * Returns whether an account, open or closed, signs in with an address. One
 * not confirmed yet is in no account's list of addresses, only here.
 */
const isSignInAddress = async (
  payload: BasePayload,
  address: string,
): Promise<boolean> =>
  Boolean(
    await payload.findOne({
      collection: 'users',
      depth: 0,
      overrideAccess: true,
      select: {},
      trash: true,
      where: { email: { equals: address } },
    }),
  )

/**
 * Mails an address that was asked for (a sign-in link or code, or the help
 * page's check) and that no account holds: that there is no account under
 * it, and the other ways the person may have joined. The screen answers as
 * for any address, so only the inbox learns it. Called for a request whose
 * bot check was verified, and never where the app has none. At most one a
 * day to an address; with no row to lock, requests made in the same instant
 * can each send one. An address an account holds, closed or added, is left
 * to `sendHeldAddressNotice`.
 */
export const sendNoAccountNotice = async (
  payload: BasePayload,
  {
    asked,
    email,
    locale,
  }: {
    asked: 'signIn' | 'whichAddress'
    email: string
    /** The language of the page the request came from, if known. */
    locale?: unknown
  },
): Promise<void> => {
  const options = getProfileOptions(payload)
  if (!options.captcha) return
  const address = normalizeEmail(email)
  if (!address.includes('@')) return
  if (await getEmailOwner({ address, payload })) return
  if (await isSignInAddress(payload, address)) return

  const key = buildNoAccountNoticeKey(payload, address)
  const last = await payload.kv.get<{ at: number }>(key)
  const now = Date.now()
  if (last && now - last.at < DAY_MS) return
  await payload.kv.set(key, { at: now })

  const language = isSiteLocale(payload, locale)
    ? locale
    : getDefaultLocale(payload)
  const { apple, google } = options.social
  const rendered = await renderNoAccountEmail(payload, {
    asked,
    email: address,
    locale: language,
    providers: [
      ...(apple ? (['apple'] as const) : []),
      ...(google ? (['google'] as const) : []),
    ],
    signInUrl: `${getSiteOrigin(payload)}${buildSignInPath(language)}`,
    signUpUrl: `${getSiteOrigin(payload)}${buildSignUpPath(language, undefined, options.signIn)}`,
  })
  await deliverEmail(payload, { to: address, ...rendered })
}
