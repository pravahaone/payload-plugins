import {
  createPayloadRequest,
  type BasePayload,
  type Endpoint,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { smsConfigured } from '@pravahaone/payload-messaging/server'
import {
  getTransactionKv,
  lockRow,
  readJsonBody,
  refuse,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import {
  findPhoneOwner,
  listPhoneRows,
  normalizePhoneNumber,
  textsReach,
  updatePhoneRows,
} from '../../account/phones'
import { withData } from '../../account/refusals'
import { authOf } from '../../auth/instance'

/**
 * `POST /api/users/request-phone-verification` `{ number }` - sends a
 * one-time code to one of the caller's own, not-yet-verified numbers.
 *
 * This is the only way a code gets sent. Better Auth's own
 * `/phone-number/send-otp` is unauthenticated and sends to any number in the
 * body (an SMS-bombing and cost vector), so it is in `disabledPaths` and this
 * endpoint calls the plugin's primitive server-side
 * (`auth.api.sendPhoneNumberOTP`, which the router's disabled-path check does
 * not see). The library provides OTP generation, storage in the
 * `verification` table keyed on the number, expiry and the per-code attempt
 * cap. This endpoint owns who may ask (a signed-in member), for what (a row
 * already on their own profile; the account page's dialog adds the number
 * first), how often (the cooldown and the daily cap), and the claim
 * precheck.
 *
 * Session-bound, self-service, the same shape as `promoteEmailEndpoint`.
 *
 * The limits live here because the plugin's rate limit keys on
 * `/phone-number/*` HTTP paths, which are disabled, and `auth.api` calls
 * bypass the limiter entirely. They count per account in `payload.kv`, as
 * `requestAddEmailEndpoint`'s does, never per number: a member changes the
 * number with their own write, and every text costs the site.
 *
 * Answers `{ ok: true }` and sets the row's `verificationRequestedAt`
 * whether a code is texted or, for a number another profile has verified,
 * not; "not your number" and "no such row" share one status. A refused text
 * answers 502, and no SMS provider answers 503, so a member does not wait
 * for a code that cannot come.
 */
const PHONE_OTP_COOLDOWN_MS = 60 * 1000

/** Codes one account may have texted in a day, whichever numbers. */
const PHONE_OTP_DAILY_CAP = 10

const DAY_MS = 24 * 60 * 60 * 1000

/** The account's last send, and how many since the day's first. */
type PhoneOtpSends = { at: number; count: number; since: number }

/**
 * Takes one of the account's daily texts, read and written under a lock on
 * its row, on the transaction's own connection (`getTransactionKv`), so parallel
 * requests are counted one after another: the reason it
 * may not (a code a minute ago, when `cooldown` is asked, or the day's cap),
 * or undefined once it is counted. This route counts alike whether or not a
 * text leaves, so the limits say nothing about who holds the number; a
 * second-step code gives back a text the provider refused (`giveTextBack`).
 */
const takeText = (
  req: PayloadRequest,
  userId: number | string,
  cooldown: boolean,
): Promise<undefined | { retryAfterMs?: number }> =>
  withTransaction(req, async () => {
    await lockRow(req, { collection: 'users', id: userId })
    const store = getTransactionKv(req)
    const sendsKey = `profile:phone-otp:${userId}`
    const now = Date.now()
    const last = await store.get<PhoneOtpSends>(sendsKey)
    const sameDay = last !== null && now - last.since < DAY_MS
    if (cooldown && last && now - last.at < PHONE_OTP_COOLDOWN_MS) {
      return { retryAfterMs: PHONE_OTP_COOLDOWN_MS - (now - last.at) }
    }
    if (sameDay && last.count >= PHONE_OTP_DAILY_CAP) return {}
    await store.set(sendsKey, {
      at: now,
      count: sameDay ? last.count + 1 : 1,
      since: sameDay ? last.since : now,
    })
    return undefined
  })

/**
 * Counts a texted second-step code against the account's daily texts, the
 * count phone verification keeps: false once they are spent.
 */
export const countTextToday = async (
  payload: BasePayload,
  userId: number | string,
): Promise<boolean> =>
  (await takeText(
    await createPayloadRequest({ payload: payload as Payload }),
    userId,
    false,
  )) === undefined

/**
 * Gives back a text `countTextToday` took when the provider refused it, so
 * an outage does not spend the day's texts. Only the count goes down, under
 * the same lock, so a text counted meanwhile stays counted.
 */
export const giveTextBack = async (
  payload: BasePayload,
  userId: number | string,
): Promise<void> => {
  const req = await createPayloadRequest({ payload: payload as Payload })
  await withTransaction(req, async () => {
    await lockRow(req, { collection: 'users', id: userId })
    const store = getTransactionKv(req)
    const sendsKey = `profile:phone-otp:${userId}`
    const last = await store.get<PhoneOtpSends>(sendsKey)
    if (!last || last.count < 1) return
    await store.set(sendsKey, { ...last, count: last.count - 1 })
  })
}

export const requestPhoneVerificationEndpoint: Endpoint = {
  method: 'post',
  path: '/request-phone-verification',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const body = await readJsonBody<{ number?: unknown }>(req)

    const number =
      typeof body.number === 'string'
        ? normalizePhoneNumber(body.number, payload)
        : undefined

    if (!number) {
      throw refuse(
        400,
        'profile.refusals.invalidPhone',
        'That is not a valid phone number.',
      )
    }

    // Only to the countries the app texts: a premium number abroad costs
    // the app whatever its carrier charges.
    if (!textsReach(number, payload)) {
      throw refuse(
        400,
        'profile.refusals.phoneCountryNotTexted',
        'This site does not send text messages to numbers in that country.',
      )
    }

    const rows = await listPhoneRows({ payload, req, userId: user.id })
    const row = rows.find((candidate) => candidate.number === number)

    if (!row) {
      throw refuse(
        404,
        'profile.refusals.notYourNumber',
        'That number is not on your account.',
      )
    }

    if (row.verified) {
      return Response.json({ ok: true, alreadyVerified: true })
    }

    // Asked before the send rather than caught after it: with no SMS plugin
    // `sendSms` throws, and the person is told the channel is not
    // set up instead of that a code is on its way.
    if (!smsConfigured(payload)) {
      throw refuse(
        503,
        'profile.refusals.textsNotSetUp',
        'Text messages are not set up on this site yet, so phone numbers cannot be verified here.',
      )
    }

    const limited = await takeText(req, user.id, true)
    if (limited?.retryAfterMs !== undefined) {
      throw withData(
        refuse(
          429,
          'profile.refusals.codeSentRecently',
          'A code was sent recently. Wait a minute before asking for another.',
        ),
        { retryAfterMs: limited.retryAfterMs },
      )
    }
    // No `retryAfterMs`: the page counts that down as a cooldown.
    if (limited) {
      throw refuse(
        429,
        'profile.refusals.tooManyCodesToday',
        'Too many codes were sent today. Try again tomorrow.',
      )
    }

    // A number is unique only once verified, so one another profile has
    // verified gets no code. Its row is marked as a texted one is, so the
    // member's profile reads the same whoever has verified the number.
    const claim = await findPhoneOwner({ number, payload, req })
    const heldElsewhere =
      claim !== undefined &&
      String(claim.owner.id) !== String(user.id) &&
      Boolean(claim.row.verified)

    if (!heldElsewhere) {
      try {
        await authOf(payload).api.sendPhoneNumberOTP({
          body: { phoneNumber: number },
        })
      } catch (error) {
        payload.logger.error(
          { err: error, userId: user.id },
          'request-phone-verification: sendPhoneNumberOTP failed',
        )

        throw refuse(
          502,
          'profile.refusals.codeNotSent',
          'Could not send a code right now. Try again in a minute.',
        )
      }
    }

    await updatePhoneRows({
      mutate: (current) =>
        current.map((candidate) =>
          candidate.number === number
            ? {
                ...candidate,
                verificationRequestedAt: new Date().toISOString(),
              }
            : candidate,
        ),
      payload,
      req,
      userId: user.id,
    })

    return Response.json({ ok: true })
  },
}
