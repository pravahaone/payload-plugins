import type { BetterAuthPlugin } from 'better-auth'
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from 'better-auth/api'

import type { BasePayload, Payload } from 'payload'

import {
  checkSecondStepCode,
  countStepUpFailure,
  clearStepUpFailures,
  getStepUpLockError,
  type CodeRefusal,
} from '../account/step-up'
import type { AuthEmailKind } from '../email/auth-email'
import { resolveEmailLocale } from '../email/email-locale'
import { getSiteOrigin } from '../lib/site-origin'
import { getProfileOptions } from '../options'
import { sendAuthMessage } from './auth-mail'
import { getAuth } from './instance'
import { getStrongSecondSteps } from './second-step'
import { syncSecondStepFlag } from './sync-second-step-flag'

const CODE_NEEDED = 'TWO_FACTOR_CODE_NEEDED'

/**
 * Forgets every browser remembered for the account's second step: Better
 * Auth keeps each as a verification whose value is the account's id, as it
 * does a pending challenge, which goes too.
 */
export const forgetTrustedBrowsers = async (
  payload: BasePayload,
  userId: number | string,
): Promise<void> => {
  await payload.db.deleteMany({
    collection: 'verifications',
    where: { value: { equals: String(userId) } },
  })
}

/**
 * Emails every verified address of an account, so losing one mailbox hides
 * nothing. The button leads to `path` in the app, in the reader's language:
 * the password reset by default.
 */
export const sendAuthEmailToEveryAddress = async (
  payload: BasePayload,
  userId: number | string,
  kind: AuthEmailKind,
  {
    path = '/login/forgot-password',
    url,
    values,
  }: {
    path?: string
    url?: string
    /** By the reader's language, where a value is a date to print in it. */
    values?:
      | ((
          locale: string,
          user: { timezone?: null | string },
        ) => Record<string, string>)
      | Record<string, string>
  } = {},
): Promise<void> => {
  const user = (await payload.findByID({
    collection: 'users',
    depth: 0,
    disableErrors: true,
    id: userId,
    overrideAccess: true,
    select: {
      email: true,
      emails: true,
      preferredLocale: true,
      timezone: true,
    },
  })) as null | {
    email?: null | string
    emails?: { address?: null | string }[] | null
    preferredLocale?: null | string
    timezone?: null | string
  }
  if (!user) return
  const addresses = new Set(
    [...(user.emails ?? []).map((row) => row.address), user.email].filter(
      (address): address is string => Boolean(address),
    ),
  )
  const locale = resolveEmailLocale(payload, {
    preferred: user.preferredLocale,
  })
  for (const email of addresses) {
    await sendAuthMessage(payload, {
      email,
      kind,
      locale,
      url: url ?? `${getSiteOrigin(payload)}/${locale}${path}`,
      ...(values
        ? {
            values:
              typeof values === 'function' ? values(locale, user) : values,
          }
        : {}),
    })
  }
}

const refusal = (code: string, status: 'BAD_REQUEST' | 'TOO_MANY_REQUESTS') =>
  // server-string: the code alone, which the page words
  new APIError(status, { code, message: code })

const locked = () => refusal('ACCOUNT_TEMPORARILY_LOCKED', 'TOO_MANY_REQUESTS')

/** Returns the refusal of a code, as Better Auth's own routes word it. */
const codeRefusal = (refused: CodeRefusal) =>
  refused === 'locked'
    ? locked()
    : refusal(
        refused === 'codeNeeded' ? CODE_NEEDED : 'INVALID_CODE',
        'BAD_REQUEST',
      )

/**
 * Throws unless the request gives the password, where the account has one,
 * and a current second-step code (`checkSecondStepCode`), as turning two-step
 * off, or replacing the app when `twoFactor.mode` is `'mandatory'`, needs.
 * Wrong answers count toward the step-up lock.
 */
const assertPasswordAndCode = async (
  payload: Payload,
  ctx: { body?: Record<string, unknown>; headers?: Headers },
  userId: string,
): Promise<void> => {
  // Before the password, so a locked account cannot test passwords.
  if (await getStepUpLockError(payload, userId)) throw locked()

  const headers = ctx.headers ?? new Headers()
  const auth = getAuth(payload)
  const { internalAdapter } = await auth.$context
  const password =
    typeof ctx.body?.password === 'string' ? ctx.body.password : ''
  if ((await internalAdapter.findCredentialAccount(userId))?.password) {
    const right = await auth.api
      .verifyPassword({ body: { password }, headers })
      .then(
        () => true,
        () => false,
      )
    if (!right) {
      if (await countStepUpFailure(payload, userId)) throw locked()
      throw refusal('INVALID_PASSWORD', 'BAD_REQUEST')
    }
    // The lock again, as Payload's login reads it after a right password:
    // wrong ones sent at once may have locked it while this one was checked.
    if (await getStepUpLockError(payload, userId)) throw locked()
  }

  const refused = await checkSecondStepCode(payload, userId, {
    body: ctx.body,
    headers,
  })
  if (refused) throw codeRefusal(refused)
  await clearStepUpFailures(payload, userId)
}

/** Returns whether the route answered as it does when it succeeds. */
const succeeded = (returned: unknown, key: string): boolean =>
  typeof returned === 'object' &&
  returned !== null &&
  !(returned instanceof Error) &&
  key in returned

/**
 * Returns the checks and notices around a change to how an account's second
 * step works. Turning it off needs a code; the owner is mailed at every
 * verified address when it is turned off, a passkey is removed or backup codes
 * are renewed; and remembered browsers are forgotten when it is turned off and
 * on "sign out everywhere".
 */
export const twoFactorChangesPlugin = (
  getPayload: () => BasePayload,
): BetterAuthPlugin => ({
  id: 'pravaha-two-factor-changes',
  $ERROR_CODES: {
    [CODE_NEEDED]: {
      code: CODE_NEEDED,
      message: 'A code from the second step is needed',
    },
  },
  hooks: {
    before: [
      {
        matcher: (ctx) => ctx.path === '/two-factor/disable',
        handler: createAuthMiddleware(async (ctx) => {
          const session = await getSessionFromCtx(ctx)
          // No session: the route refuses it itself.
          if (!session) return
          const payload = getPayload() as Payload
          // Two-step is on from a passkey alone: there is no app to turn off,
          // and the passkey keeps it on while the account holds it.
          const steps = await getStrongSecondSteps(payload, session.user.id)
          if (steps.passkey && !steps.app)
            throw refusal('TOTP_NOT_ENABLED', 'BAD_REQUEST')
          await assertPasswordAndCode(payload, ctx, session.user.id)
        }),
      },
      {
        // With `twoFactor.mode` `'mandatory'`, the app cannot be turned off, so
        // a new phone gets a new secret here: after the password and a current
        // code, the old one is marked unconfirmed, which Better Auth's enable
        // replaces.
        matcher: (ctx) => ctx.path === '/two-factor/enable',
        handler: createAuthMiddleware(async (ctx) => {
          const payload = getPayload() as Payload
          if (getProfileOptions(payload).twoFactor.mode !== 'mandatory') return
          // Turning on the emailed code changes nothing while it is on.
          if (ctx.body?.method === 'otp') return
          const session = await getSessionFromCtx(ctx)
          if (!session) return
          const { app } = await getStrongSecondSteps(payload, session.user.id)
          if (!app) return
          await assertPasswordAndCode(payload, ctx, session.user.id)
          await payload.db.updateMany({
            collection: 'twoFactors',
            data: { verified: false },
            where: { user: { equals: session.user.id } },
          })
        }),
      },
      {
        // Before the sessions go, while this one still names the account.
        matcher: (ctx) => ctx.path === '/revoke-sessions',
        handler: createAuthMiddleware(async (ctx) => {
          const session = await getSessionFromCtx(ctx)
          if (session)
            await forgetTrustedBrowsers(getPayload(), session.user.id)
        }),
      },
    ],
    after: [
      {
        matcher: (ctx) =>
          ctx.path === '/two-factor/disable' ||
          ctx.path === '/two-factor/generate-backup-codes' ||
          ctx.path === '/passkey/delete-passkey',
        handler: createAuthMiddleware(async (ctx) => {
          const { path } = ctx
          const returned = ctx.context.returned
          const done =
            path === '/two-factor/generate-backup-codes'
              ? succeeded(returned, 'backupCodes')
              : succeeded(returned, 'status')
          const userId =
            ctx.context.session?.user.id ??
            (await getSessionFromCtx(ctx))?.user.id
          if (!done || !userId) return

          const payload = getPayload()
          let kind: AuthEmailKind =
            path === '/passkey/delete-passkey'
              ? 'passkeyRemoved'
              : 'backupCodesRenewed'
          if (path === '/two-factor/disable') {
            // Better Auth has turned the flag off; a passkey keeps it on.
            await syncSecondStepFlag(payload, userId)
            await forgetTrustedBrowsers(payload, userId)
            const { passkey } = await getStrongSecondSteps(payload, userId)
            kind = passkey ? 'authenticatorAppRemoved' : 'twoFactorOff'
          }
          await sendAuthEmailToEveryAddress(payload, userId, kind)
        }),
      },
    ],
  },
})
