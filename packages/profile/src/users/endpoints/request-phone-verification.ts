import {
  createPayloadRequest,
  type BasePayload,
  type Endpoint,
  type Payload,
  type PayloadRequest,
} from 'payload'

import { isSmsConfigured } from '@pravahaone/payload-messaging/server'
import {
  getTransactionKv,
  lockRow,
  readJsonBody,
  createRefusalError,
  requireUser,
  withTransaction,
} from '@pravahaone/shared/payload'

import {
  getPhoneOwner,
  listPhoneRows,
  normalizePhoneNumber,
  canTextNumber,
  updatePhoneRows,
} from '../../account/phones'
import { attachRefusalData } from '../../account/refusals'
import { getAuth } from '../../auth/instance'

/**
 * The `POST /api/users/request-phone-verification` endpoint, which texts a
 * one-time code to one of the caller's own numbers not yet verified,
 * `{ number }`.
 *
 * It is the only way a code is sent. Better Auth's own
 * `/phone-number/send-otp` needs no session and texts any number it is
 * given, so it is in `disabledPaths`, and this endpoint calls
 * `auth.api.sendPhoneNumberOTP` on the server; Better Auth keeps the code,
 * its expiry and its attempt limit. This endpoint decides who may ask (a
 * signed-in member), for which number (a row already on their profile) and
 * how often: a cooldown and a daily limit per account, in `payload.kv`, since
 * Better Auth's rate limit never sees an `auth.api` call, and never per
 * number, which a member changes with their own write.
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
 * Takes one of the account's daily texts, read and written under a lock on its
 * row, on the transaction's own connection (`getTransactionKv`), so parallel
 * requests are counted one after another: the reason it may not (a code a
 * minute ago, when `cooldown` is asked, or the day's cap), or undefined once it
 * is counted. This route counts alike whether or not a text leaves, so the
 * limits say nothing about who holds the number; a second-step code gives back
 * a text the provider refused (`restoreTextCount`).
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
export const restoreTextCount = async (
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
      throw createRefusalError(
        400,
        'profile.refusals.invalidPhone',
        'That is not a valid phone number.',
      )
    }

    // Only to the countries the app texts: a premium number abroad costs
    // the app whatever its carrier charges.
    if (!canTextNumber(number, payload)) {
      throw createRefusalError(
        400,
        'profile.refusals.phoneCountryNotTexted',
        'This site does not send text messages to numbers in that country.',
      )
    }

    const rows = await listPhoneRows({ payload, req, userId: user.id })
    const row = rows.find((candidate) => candidate.number === number)

    if (!row) {
      throw createRefusalError(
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
    if (!isSmsConfigured(payload)) {
      throw createRefusalError(
        503,
        'profile.refusals.textsNotSetUp',
        'Text messages are not set up on this site yet, so phone numbers cannot be verified here.',
      )
    }

    const limited = await takeText(req, user.id, true)
    if (limited?.retryAfterMs !== undefined) {
      throw attachRefusalData(
        createRefusalError(
          429,
          'profile.refusals.codeSentRecently',
          'You asked for a code a moment ago. Wait a minute before asking for another.',
        ),
        { retryAfterMs: limited.retryAfterMs },
      )
    }
    // No `retryAfterMs`: the page counts that down as a cooldown.
    if (limited) {
      throw createRefusalError(
        429,
        'profile.refusals.tooManyCodesToday',
        'Too many codes were sent today. Try again tomorrow.',
      )
    }

    // A number is unique only once verified, so one another profile has
    // verified gets no code. Its row is marked as a texted one is, so the
    // member's profile reads the same whoever has verified the number.
    const claim = await getPhoneOwner({ number, payload, req })
    const heldElsewhere =
      claim !== undefined &&
      String(claim.owner.id) !== String(user.id) &&
      Boolean(claim.row.verified)

    if (!heldElsewhere) {
      try {
        await getAuth(payload).api.sendPhoneNumberOTP({
          body: { phoneNumber: number },
        })
      } catch (error) {
        payload.logger.error(
          { err: error, userId: user.id },
          'request-phone-verification: sendPhoneNumberOTP failed',
        )

        throw createRefusalError(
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
