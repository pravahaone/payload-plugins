import { passkey } from '@better-auth/passkey'
import { payloadAdapter } from '@delmaredigital/payload-better-auth'
import { betterAuth } from 'better-auth'
import type { AuthContext, BetterAuthOptions } from 'better-auth'
import {
  captcha,
  type CaptchaOptions,
  emailOTP,
  lastLoginMethod,
  magicLink,
  phoneNumber,
  twoFactor,
} from 'better-auth/plugins'
// Lets the declarations name zod's types that Better Auth's carry (TS2883).
import type {} from 'zod/v4/core'

import type { BasePayload } from 'payload'

import {
  getMessagingOptions,
  sendSms,
  isSmsConfigured,
} from '@pravahaone/payload-messaging/server'

import { getResetMailKind } from '../account/email-change-revert'
import { validateUserInfo } from '../account/email-claim'
import { normalizePhoneNumber, canTextNumber } from '../account/phones'
import {
  resolveEmailLocale,
  getPreferredLocaleByEmail,
  getPreferredLocaleByPhone,
} from '../email/email-locale'
import { USER_ADDITIONAL_FIELDS } from '../lib/additional-fields'
import { MIN_PASSWORD_LENGTH } from '../lib/password-rules'
import { getSiteOrigin } from '../lib/site-origin'
import {
  getProfileOptions,
  resolveProfileOptions,
  type ProfileOptionsSource,
  type ResolvedProfileOptions,
} from '../options'
import { buildSmsBody } from '../sms/build-sms-body'
import {
  countTextToday,
  restoreTextCount,
} from '../users/endpoints/request-phone-verification'
import {
  runTaskAfterResponse,
  getCodeMailKind,
  sendAuthMessage,
} from './auth-mail'
import { avatarSourcesPlugin } from './avatar-sources'
import type { TermsVersionSource } from './build-terms-acceptance'
import { authDatabaseHooks, type AuthDeps } from './database-hooks'
import { enrollmentGuardPlugin } from './enrollment-guard'
import { joiningPlugin } from './joining'
import { getCookieLifetimeSeconds } from './lifetimes'
import { nameLinkedAccountAddress } from './linked-account-address'
import { assertTermsAccepted } from './magic-link-guard'
import { findAccountIDByEmail, mailTurnPlugin, takeMailTurn } from './mail-turn'
import { mapAppleProfileToUser } from './map-apple-profile-to-user'
import { mapGoogleProfileToUser } from './map-google-profile-to-user'
import { newDeviceNoticePlugin } from './new-device-notice'
import { hasBotCheckToken, isSignInMailRequest } from './no-account-notice'
import { passwordHasher, passwordPolicyPlugin } from './password-policy'
import { RECENT_SIGN_IN_SECONDS, recentSignInPlugin } from './recent-sign-in'
import { errorLanguagePlugin } from './resolve-error-language'
import { sameCodeAnswerPlugin } from './same-code-answer'
import {
  setCodeNotSentFlag,
  secondStepOnPlugin,
  secondStepPlugin,
} from './second-step'
import { hashSignInLinkToken, SIGN_IN_LINK_PAGE } from './sign-in-link'
import { buildSyntheticUser, syntheticTermsPlugin } from './synthetic-user'
import {
  forgetTrustedBrowsers,
  twoFactorChangesPlugin,
} from './two-factor-changes'
import { twoFactorResetPlugin } from './two-factor-reset'
import { sendVerificationMail } from './verification-mail'
import { queueWelcomeMail } from './welcome-mail'
import { whichAddressPlugin } from './which-address'

/**
 * Returns the language a user record names, which Better Auth passes because
 * `USER_ADDITIONAL_FIELDS` declares it.
 */
const getPreferredLocale = (user: object): null | string | undefined =>
  (user as { preferredLocale?: null | string }).preferredLocale

/**
 * Whether each social provider may create an account or only sign in and
 * link, read by both the config and the sign-up screen. Both may create
 * one: the account is unfinished until its owner accepts the terms
 * (`joiningPlugin`).
 */
const SOCIAL_PROVIDER_DISABLE_SIGN_UP = {
  apple: false,
  google: false,
} as const

/**
 * Returns whether each social provider's sign-up is disabled, for the sign-in
 * page to pass down: `true` means that provider cannot create an account.
 */
export const getSocialProviderDisableSignUp = () =>
  SOCIAL_PROVIDER_DISABLE_SIGN_UP

/**
 * Returns the social providers the options turn on, in the order a screen
 * offers them: the one list every screen, mail and login takes them from.
 */
export const listSocialProviders = ({
  social: { apple, google },
}: Pick<ResolvedProfileOptions, 'social'>): Array<'apple' | 'google'> => [
  ...(google ? (['google'] as const) : []),
  ...(apple ? (['apple'] as const) : []),
]

/**
 * Returns the social providers this app configures, for the sign-in page (a
 * server component) to pass down: a button belongs on the page only for a
 * provider `buildSocialProviders()` registers.
 */
export const getConfiguredSocialProviders = (
  source: ProfileOptionsSource,
): Array<'apple' | 'google'> => listSocialProviders(getProfileOptions(source))

/**
 * Returns each provider whose credentials are configured. Both map a
 * verified secondary address to its profile's primary one, so Better Auth's
 * link-by-email finds the profile.
 */
const buildSocialProviders = ({ getPayload, options }: AuthDeps) => {
  const { apple, google } = options.social
  return {
    ...(google
      ? {
          google: {
            clientId: google.clientId,
            clientSecret: google.clientSecret,
            disableSignUp: SOCIAL_PROVIDER_DISABLE_SIGN_UP.google,
            mapProfileToUser: mapGoogleProfileToUser(getPayload),
          },
        }
      : {}),
    ...(apple
      ? {
          apple: {
            clientId: apple.clientId,
            clientSecret: apple.clientSecret,
            disableSignUp: SOCIAL_PROVIDER_DISABLE_SIGN_UP.apple,
            mapProfileToUser: mapAppleProfileToUser(getPayload),
          },
        }
      : {}),
  }
}

/**
 * Returns the Better Auth plugins every app registers. Magic link and email OTP
 * pass no second-factor challenge, so an account with a passkey or an app gets
 * no session from them (`assertNoSingleFactorSignIn`); for any other, whoever
 * holds the mailbox holds the account.
 */
const alwaysOnPlugins = (deps: AuthDeps) => [
  // A passkey needs no second step, so it proves its PIN or fingerprint too.
  passkey({
    authenticatorSelection: { userVerification: 'required' },
    // Undefined where the app names none: Better Auth takes the base URL's host.
    rpID: deps.options.auth.passkeyRpID,
  }),
  // First, so an unfinished account is refused before any plugin acts.
  joiningPlugin(deps),
  enrollmentGuardPlugin(),
  avatarSourcesPlugin(deps),
  passwordPolicyPlugin(deps),
  recentSignInPlugin(),
  // Before the wording of refusals, which then words its answer.
  sameCodeAnswerPlugin(),
  mailTurnPlugin(deps),
  syntheticTermsPlugin(deps),
  errorLanguagePlugin(deps),

  // Before `twoFactor`, so the flag it turns on holds this sign-in.
  secondStepOnPlugin(deps.getPayload),
  twoFactor({
    // A member without a password enrolls too; `enrollmentGuardPlugin` holds
    // the precondition, and one with a password still gives it.
    allowPasswordless: true,
    trustDeviceMaxAge: getCookieLifetimeSeconds('trustedDevice'),
    otpOptions: {
      // Stored as its hash, as Better Auth's links and emailed codes are. The
      // phone plugin's codes are not (it cannot hash them), and backup codes
      // and the app's secret are encrypted.
      storeOTP: 'hashed',
      // By text only to a verified primary number the member chose for it,
      // in a country the app texts, within the account's daily texts, and
      // by email otherwise. A text the provider refuses goes by email too,
      // and a mail it refuses is marked so the answer says no code was sent:
      // Better Auth logs a throw from here and still answers that it was.
      sendOTP: async ({ otp, user }, ctx) => {
        const { phoneNumber, phoneNumberVerified, twoFactorOtpChannel } =
          user as typeof user & {
            phoneNumber?: null | string
            phoneNumberVerified?: boolean | null
            twoFactorOtpChannel?: null | string
          }
        const payload = deps.getPayload()
        if (
          twoFactorOtpChannel === 'sms' &&
          phoneNumberVerified &&
          typeof phoneNumber === 'string' &&
          phoneNumber &&
          canTextNumber(phoneNumber, payload) &&
          isSmsConfigured(payload) &&
          (await countTextToday(payload, user.id))
        ) {
          try {
            await sendSms(payload, {
              body: buildSmsBody(
                resolveEmailLocale(payload, {
                  preferred: getPreferredLocale(user),
                }),
                'secondFactorCode',
                { code: otp },
                getMessagingOptions(payload).messages,
              ),
              to: phoneNumber,
            })
            return
          } catch (error) {
            payload.logger.error({
              err: error,
              msg: 'profile: a second-step code could not be texted, so it goes by email',
              userId: user.id,
            })
            await restoreTextCount(payload, user.id).catch(
              (giveBackError: unknown) => {
                payload.logger.error({
                  err: giveBackError,
                  msg: 'profile: a refused text could not be given back to the day',
                  userId: user.id,
                })
              },
            )
          }
        }
        try {
          await sendAuthMessage(payload, {
            code: otp,
            email: user.email,
            kind: 'secondFactorCode',
            preferred: getPreferredLocale(user),
          })
        } catch (error) {
          payload.logger.error({
            err: error,
            msg: 'profile: a second-step code could not be emailed',
            userId: user.id,
          })
          setCodeNotSentFlag(ctx)
        }
      },
    },
  }),
  // After `twoFactor`, so it narrows the methods that plugin's answer lists.
  secondStepPlugin(deps.getPayload),
  twoFactorChangesPlugin(deps.getPayload),
  twoFactorResetPlugin(deps.getPayload),
  whichAddressPlugin(deps.getPayload),

  // Registered for its code only: every route it adds is in `disabledPaths`,
  // and the phone endpoints call it on the server.
  phoneNumber({
    allowedAttempts: 3,
    expiresIn: deps.options.sms.codeExpiresIn,
    otpLength: 6,
    phoneNumberValidator: (value) =>
      normalizePhoneNumber(value, deps.getPayload()) !== undefined,
    sendOTP: async ({ code, phoneNumber: to }) => {
      const payload = deps.getPayload()
      await sendSms(payload, {
        body: buildSmsBody(
          resolveEmailLocale(payload, {
            preferred: await getPreferredLocaleByPhone(payload, to),
          }),
          'verifyPhone',
          // Whole minutes, rounded down: the text never names more time
          // than the code has.
          {
            code,
            minutes: Math.floor(deps.options.sms.codeExpiresIn / 60),
          },
          getMessagingOptions(payload).messages,
        ),
        to,
      })
    },
  }),

  // Signs up an unknown address only when the request carries the terms
  // checkbox, through the captcha, and answers it as a known one
  // (`assertTermsAccepted`).
  ...(deps.options.signIn.emailLink
    ? [
        magicLink({
          // Better Auth's own hash, by a function the page shares.
          storeToken: { type: 'custom-hasher', hash: hashSignInLinkToken },
          // The mail links to the site's page with the link's own query, never to
          // Better Auth's route, which signs in when anything fetches it, a mail
          // scanner included; the page waits for a press.
          sendMagicLink: async ({ email, url }) => {
            const payload = deps.getPayload()
            await runTaskAfterResponse(payload, async () => {
              // A link that signs up an address with no account is held by the
              // captcha instead.
              const account = await findAccountIDByEmail(payload, email)
              if (
                account !== undefined &&
                !(await takeMailTurn(payload, { account, kind: 'magicLink' }))
              ) {
                return
              }
              const locale = resolveEmailLocale(payload, {
                preferred: await getPreferredLocaleByEmail(payload, email),
                url,
              })
              await sendAuthMessage(payload, {
                email,
                kind: 'magicLink',
                locale,
                url: `${getSiteOrigin(payload)}/${locale}/${SIGN_IN_LINK_PAGE}${url.slice(url.indexOf('?'))}`,
              })
            })
          },
        }),
      ]
    : []),

  ...(deps.options.signIn.emailCode
    ? [
        emailOTP({
          disableSignUp: true,
          expiresIn: 300,
          otpLength: 6,
          storeOTP: 'hashed',
          async sendVerificationOTP({ email, otp, type }) {
            const payload = deps.getPayload()
            await runTaskAfterResponse(payload, async () =>
              sendAuthMessage(payload, {
                code: otp,
                email,
                kind: getCodeMailKind(type),
                preferred: await getPreferredLocaleByEmail(payload, email),
              }),
            )
          },
        }),
      ]
    : []),

  // A cookie the sign-in screens read.
  lastLoginMethod({ maxAge: getCookieLifetimeSeconds('lastSignInMethod') }),

  // After `twoFactor`, so it sees a sign-in only once its code is given.
  newDeviceNoticePlugin({ getPayload: deps.getPayload }),
]

/** The passkey routes that add a passkey or sign in with one. */
const PASSKEY_DOORS = [
  '/passkey/generate-register-options',
  '/passkey/verify-registration',
  '/passkey/generate-authenticate-options',
  '/passkey/verify-authentication',
]

/** The routes that set, change or reset a password. */
const PASSWORD_DOORS = [
  '/request-password-reset',
  '/reset-password',
  '/change-password',
  '/email-otp/request-password-reset',
  '/email-otp/reset-password',
  '/forget-password/email-otp',
]

/** Returns the Better Auth plugins, with the app's captcha where it has one. */
const buildPlugins = (deps: AuthDeps) => [
  ...alwaysOnPlugins(deps),
  ...(deps.options.captcha ? [signUpCaptcha(deps.options.captcha)] : []),
]

/**
 * Returns Better Auth's captcha plugin, on sign-up and on "which address did I
 * use?" by default: the adapter's admin login view sends no token, so sign-in
 * and reset are held by `rateLimit` instead. A link request is a sign-up when
 * it carries the terms checkbox. One without it, and a request for a sign-in
 * code, sign in and need no token; where one of them carries a token, the
 * token is verified and a wrong one refused, since only a verified one lets
 * the request mail an address that has no account (`sendNoAccountNotice`).
 * `/which-address` is held whatever `endpoints` the app lists: it mails an
 * address it is given, and no staff screen calls it.
 */
export const signUpCaptcha = (options: CaptchaOptions) => {
  const endpoints = options.endpoints ?? [
    '/sign-up/email',
    '/sign-in/magic-link',
  ]
  const plugin = captcha({
    ...options,
    endpoints: [...new Set([...endpoints, '/which-address'])],
  })
  const signInMail = captcha({
    ...options,
    endpoints: ['/sign-in/magic-link', '/email-otp/send-verification-otp'],
  })
  return {
    ...plugin,
    onRequest: async (request: Request, ctx: AuthContext) => {
      const path = new URL(request.url).pathname
      if (
        path.endsWith('/sign-in/magic-link') ||
        path.endsWith('/email-otp/send-verification-otp')
      ) {
        const body = (await request
          .clone()
          .json()
          .catch(() => null)) as Parameters<typeof isSignInMailRequest>[1]
        const route = path.endsWith('/sign-in/magic-link')
          ? '/sign-in/magic-link'
          : '/email-otp/send-verification-otp'
        if (isSignInMailRequest(route, body)) {
          return hasBotCheckToken(request)
            ? signInMail.onRequest(request, ctx)
            : undefined
        }
      }
      return plugin.onRequest(request, ctx)
    },
  }
}

/**
 * Returns the Better Auth options, bound to the app's Payload. Callbacks reach
 * Payload through `getPayload`, so the same shape serves schema derivation
 * before Payload exists (with a getter that throws) and the live instance
 * after.
 */
const createBetterAuthOptions = (deps: AuthDeps) => {
  const { getPayload } = deps
  const baseURL = deps.options.auth.baseUrl
  // The requests that confirm an account's address for the first time.
  const unconfirmed = new WeakSet<Request>()
  return {
    account: {
      accountLinking: {
        // A provider that asserts a verified address links, on a bare
        // sign-in, to the profile whose verified address it is; a signed-in
        // member may link one with another address, which
        // `validateUserInfo` refuses when another profile claims it.
        allowDifferentEmails: true,
        enabled: true,
        // No provider is believed about an address it does not verify.
        trustedProviders: [],
      },
    },

    advanced: {
      // Ids are UUIDs, and the database makes every row's (Payload's
      // uuidv7): under `'uuid'` the adapter drops an id Better Auth derives
      // itself. Under `false` that id is base64 and reaches Payload, which
      // hands it to the uuid column on a site with `allowIDOnCreate`.
      database: { generateId: 'uuid' },
      ipAddress: deps.options.auth.ipAddress,
    },
    baseURL,
    ...(deps.options.auth.secret ? { secret: deps.options.auth.secret } : {}),

    databaseHooks: authDatabaseHooks(deps),

    // Routes closed to HTTP only; `auth.api` still calls them in-process.
    disabledPaths: [
      // With `signIn.passkey` off the plugin stays for its table, and the
      // routes that add a passkey or sign in with one are closed.
      ...(deps.options.signIn.passkey ? [] : PASSKEY_DOORS),
      // With `signIn.password` off, nobody asks for a reset or sets one.
      ...(deps.options.signIn.password ? [] : PASSWORD_DOORS),
      // The phone plugin's every route: phone sign-in is not offered.
      '/sign-in/phone-number',
      '/phone-number/send-otp',
      '/phone-number/verify',
      '/phone-number/request-password-reset',
      '/phone-number/reset-password',
      // The email change runs through the plugin's endpoint and its step-up.
      '/change-email',
    ],

    emailAndPassword: {
      enabled: deps.options.signIn.password,
      // Checked where a password is set or changed, never at sign-in.
      minPasswordLength: MIN_PASSWORD_LENGTH,
      // Signing up with an address that has an account answers as a new
      // signup would, and mails the owner instead.
      customSyntheticUser: buildSyntheticUser(deps),
      onExistingUserSignUp: async ({ user }) => {
        await runTaskAfterResponse(getPayload(), async () => {
          const account = user.id
          if (
            !(await takeMailTurn(getPayload(), {
              account,
              kind: 'existingAccount',
            }))
          ) {
            return
          }
          await sendAuthMessage(getPayload(), {
            email: user.email,
            kind: 'existingAccount',
            preferred: getPreferredLocale(user),
          })
        })
      },
      password: passwordHasher(getPayload),
      requireEmailVerification: true,
      // A reset signs the account out everywhere, and forgets the browsers
      // that skipped the second step.
      onPasswordReset: async ({ user }) => {
        await forgetTrustedBrowsers(getPayload(), user.id)
      },
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ url, user }) => {
        // The reset after an address change is undone is the site's own,
        // and always goes.
        const kind = getResetMailKind(String(user.id))
        await runTaskAfterResponse(getPayload(), async () => {
          if (
            kind === 'resetPassword' &&
            !(await takeMailTurn(getPayload(), { account: user.id, kind }))
          ) {
            return
          }
          await sendAuthMessage(getPayload(), {
            email: user.email,
            kind,
            preferred: getPreferredLocale(user),
            url,
          })
        })
      },
    },

    emailVerification: {
      // A member is welcomed when their address is first confirmed: the
      // hook before says whether it was confirmed already.
      afterEmailVerification: async (user, request) => {
        if (!request || !unconfirmed.delete(request)) return
        await queueWelcomeMail(getPayload(), { userId: user.id })
      },
      autoSignInAfterVerification: true,
      beforeEmailVerification: (user, request) => {
        if (request && !user.emailVerified) unconfirmed.add(request)
        return Promise.resolve()
      },
      // A password sign-in refused because the address is not confirmed
      // sends the confirmation again, in that mail's turn of once a minute.
      sendOnSignIn: true,
      sendOnSignUp: true,
      // A request over HTTP is a visitor's; the site's own code calls
      // `auth.api` with none.
      sendVerificationEmail: (data, request) =>
        runTaskAfterResponse(getPayload(), () =>
          sendVerificationMail(getPayload(), data, {
            atSignIn:
              request !== undefined &&
              new URL(request.url).pathname.endsWith('/sign-in/email'),
            fromVisitor: request !== undefined,
          }),
        ),
    },

    hooks: {
      after: nameLinkedAccountAddress(),
      before: assertTermsAccepted(getPayload),
    },

    ...(baseURL ? { onAPIError: { errorURL: `${baseURL}/auth/error` } } : {}),

    // Never `nextCookies()`: the adapter passes cookies through itself, and
    // with both the admin panel resubmits its forms without end.
    plugins: buildPlugins(deps),

    // A window resets after that long without a request, not on a rolling
    // clock, and counts per client IP: the limits leave room for a shared
    // address doing ordinary work. A profile save (`/update-user`) has no
    // rule of its own: it sends nothing and writes only the member's row.
    rateLimit: {
      customRules: {
        '/email-otp/send-verification-otp': { max: 10, window: 60 },
        '/email-otp/verify-email': { max: 15, window: 60 },
        '/request-password-reset': { max: 10, window: 60 },
        '/send-verification-email': { max: 10, window: 60 },
        '/sign-in/email': { max: 30, window: 60 },
        '/sign-in/email-otp': { max: 15, window: 60 },
        '/sign-in/magic-link': { max: 10, window: 60 },
        '/sign-up/email': { max: 15, window: 60 },
        // A second-factor code by email or text: each one can cost a text.
        '/two-factor/send-otp': { max: 5, window: 60 },
        // Read on each load of the second-step page. It takes no guess at a
        // code, so it is not held to the code routes' three in ten seconds.
        '/two-factor/methods': { max: 60, window: 60 },
        // Each one mails a link.
        '/two-factor/reset': { max: 5, window: 600 },
        // Each one can mail an address the caller names.
        '/which-address': { max: 5, window: 600 },
        // Read on every page a member opens, and no guess: counting it would
        // write a row each time.
        '/get-session': false,
      },
      enabled: true,
      max: 300,
      // In the database, so every server instance counts against one limit.
      storage: 'database',
      window: 60,
    },

    // Renewed once a day while it is used, Better Auth's own rhythm. A
    // change to how the account is reached needs a sign-in this recent.
    session: {
      expiresIn: getCookieLifetimeSeconds('session'),
      freshAge: RECENT_SIGN_IN_SECONDS,
    },

    socialProviders: buildSocialProviders(deps),

    trustedOrigins: [
      baseURL,
      ...deps.options.auth.trustedOrigins,
      // Apple posts its answer from its own origin.
      ...(deps.options.social.apple ? ['https://appleid.apple.com'] : []),
    ].filter((origin): origin is string => Boolean(origin)),

    user: {
      // Better Auth writes only the fields its schema declares, so every
      // field a hook sets is declared there too.
      additionalFields: USER_ADDITIONAL_FIELDS,
      // Confirmed at the new address alone; the email-change endpoint is the
      // only caller (the route is disabled), and it holds the step-up and the
      // revert link.
      changeEmail: { enabled: true },
      validateUserInfo: validateUserInfo(getPayload),
    },

    // Reset and verification tokens are looked up by their hash.
    verification: { storeIdentifier: 'hashed' },
  } satisfies BetterAuthOptions
}

/**
 * Builds the live Better Auth instance. Called by the plugin during Payload's
 * `onInit`, i.e. after Payload is ready, which is why the adapter can take a
 * concrete `payload` rather than a lazy getter.
 */
export const createAuth = (
  payload: BasePayload,
  currentTermsVersion: TermsVersionSource,
) =>
  betterAuth({
    ...createBetterAuthOptions({
      currentTermsVersion,
      getPayload: () => payload,
      options: getProfileOptions(payload),
    }),
    // What an authenticator app and a passkey prompt call the app: the
    // messaging plugin's `site.name`, else the server's host.
    appName:
      getMessagingOptions(payload).site.name ??
      (payload.config.serverURL
        ? new URL(payload.config.serverURL).host
        : undefined),
    database: payloadAdapter({ payloadClient: payload }),
  })

/** Every way in on: what the schema is derived with, whatever the site set. */
const EVERY_WAY_IN = {
  emailCode: true,
  emailLink: true,
  passkey: true,
  password: true,
}

/**
 * Returns the options the live instance is built with, before Payload
 * exists: the site's `signIn` options applied, so a way that is off has no
 * plugin, or no open route. No callback in them can run.
 */
export const buildBetterAuthLiveOptions = (
  options: ResolvedProfileOptions = resolveProfileOptions(),
) =>
  createBetterAuthOptions({
    currentTermsVersion: () => Promise.resolve(null),
    getPayload: () => {
      throw new Error(
        'Better Auth callbacks need a Payload instance; these options are for reading only.',
      )
    },
    options,
  })

/**
 * Returns the options before Payload exists: for deriving the schema of the
 * collections the adapter generates, for the admin views, and for tests that
 * read static settings such as rate limits. No callback in them can run. Built
 * from the plugin's resolved options where it has them, the defaults otherwise.
 */
export const buildBetterAuthSchemaOptions = (
  options: ResolvedProfileOptions = resolveProfileOptions(),
) =>
  createBetterAuthOptions({
    currentTermsVersion: () => Promise.resolve(null),
    getPayload: () => {
      throw new Error(
        'Better Auth callbacks need a Payload instance; these options are for schema only.',
      )
    },
    // The schema is the same whichever ways in a site turns on.
    options: { ...options, signIn: EVERY_WAY_IN },
  })
