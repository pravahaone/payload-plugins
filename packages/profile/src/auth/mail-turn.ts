import type { BetterAuthPlugin } from 'better-auth'
import { createAuthMiddleware } from 'better-auth/api'

import { createPayloadRequest, type BasePayload, type Payload } from 'payload'

import { takeTurn } from '../account/take-turn'

/** How long an account waits between two mails of one kind a visitor asks for. */
const MAIL_TURN_MS = 60_000

/** The emailed code each route that issues one sends, by the request's body. */
const CODE_ROUTES: Readonly<
  Record<string, (body: { type?: unknown }) => unknown>
> = {
  '/email-otp/request-password-reset': () => 'forget-password',
  '/email-otp/send-verification-otp': (body) => body.type,
  '/forget-password/email-otp': () => 'forget-password',
}

/**
 * The mails a visitor can have sent to an account, each with a turn of its
 * own: a code by its type, as Better Auth stores one code per type and
 * address.
 */
const MAIL_TURN_KINDS = [
  'code:email-verification',
  'code:forget-password',
  'code:sign-in',
  'existingAccount',
  'magicLink',
  'resetPassword',
  'verifySignup',
] as const

/** A mail a visitor can have sent to an account. */
type MailTurnKind = (typeof MAIL_TURN_KINDS)[number]

const isMailTurnKind = (value: string): value is MailTurnKind =>
  (MAIL_TURN_KINDS as readonly string[]).includes(value)

/**
 * Returns the key-value store's keys for an account's last mail of each kind.
 * They are kept by the account's id, so the store holds nothing of the
 * address and erasure finds them whatever the account held.
 */
export const buildMailTurnKeys = (account: number | string): string[] =>
  MAIL_TURN_KINDS.map((kind) => `profile:mail-turn:${kind}:${String(account)}`)

/** Returns whether an account is that of someone who has died. */
const isMemorial = async (
  payload: BasePayload,
  account: number | string,
): Promise<boolean> =>
  Boolean(
    (
      await payload.findByID({
        collection: 'users',
        depth: 0,
        disableErrors: true,
        id: account,
        overrideAccess: true,
        select: { memorializedAt: true },
        trash: true,
      })
    )?.memorializedAt,
  )

/**
 * Takes an account's turn at a kind of mail a visitor asked for. Returns
 * whether the mail may go: once a minute for each kind, and never to a
 * memorial account, whose inbox the family may read and where nobody is
 * left to sign in.
 */
export const takeMailTurn = async (
  payload: BasePayload,
  { account, kind }: { account: number | string; kind: MailTurnKind },
): Promise<boolean> =>
  !(await isMemorial(payload, account)) &&
  (await takeTurn(await createPayloadRequest({ payload: payload as Payload }), {
    account,
    everyMs: MAIL_TURN_MS,
    key: `profile:mail-turn:${kind}:${String(account)}`,
  })) === 0

/** Returns the id of the account whose address is `email`, if one is. */
export const findAccountIDByEmail = async (
  payload: BasePayload,
  email: string,
): Promise<number | string | undefined> => {
  const found = (await payload.findOne({
    collection: 'users',
    depth: 0,
    overrideAccess: true,
    select: {},
    where: { email: { equals: email } },
  })) as { id: number | string } | null
  return found?.id
}

/**
 * Returns a Better Auth plugin that answers a request for an emailed code as
 * sent, and issues none, while the account's turn at that code is taken.
 * The routes store a new code before they look the address up, and it
 * replaces the one already mailed, so the turn is taken before the route
 * runs, never in `sendVerificationOTP`. An address with no account is left
 * to the route, which answers it alike.
 */
export const mailTurnPlugin = (deps: {
  getPayload: () => BasePayload
}): BetterAuthPlugin => ({
  id: 'pravaha-mail-turn',
  hooks: {
    before: [
      {
        matcher: (ctx) => Boolean(ctx.path && ctx.path in CODE_ROUTES),
        handler: createAuthMiddleware(async (ctx) => {
          const body = (ctx.body ?? {}) as { email?: unknown; type?: unknown }
          const type = CODE_ROUTES[ctx.path ?? '']?.(body)
          const kind = `code:${String(type)}`
          if (typeof body.email !== 'string' || !isMailTurnKind(kind)) {
            return undefined
          }
          const found = await ctx.context.internalAdapter.findUserByEmail(
            body.email.toLowerCase(),
          )
          if (!found) return undefined
          const mayGo = await takeMailTurn(deps.getPayload(), {
            account: found.user.id,
            kind,
          })
          // The routes' own answer to a code they send.
          return mayGo ? undefined : { success: true }
        }),
      },
    ],
  },
})
