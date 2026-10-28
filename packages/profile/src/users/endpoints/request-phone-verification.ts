import type { Endpoint } from 'payload'

import { smsConfigured } from '@pravahaone/payload-messaging/server'
import {
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import {
  findPhoneOwner,
  listPhoneRows,
  normalizePhoneNumber,
  updatePhoneRows,
} from '../../account/phones'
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
 * Responses are deliberately uninformative: `{ ok: true }` whether or not a
 * message left, and the same status for "not your number" and "no such
 * row". The one honest error is 503 when no SMS provider is configured; a
 * member should learn that rather than wait for a code that cannot come.
 */
const PHONE_OTP_COOLDOWN_MS = 60 * 1000

/** Codes one account may have texted in a day, whichever numbers. */
const PHONE_OTP_DAILY_CAP = 10

const DAY_MS = 24 * 60 * 60 * 1000

/** The account's last send, and how many since the day's first. */
type PhoneOtpSends = { at: number; count: number; since: number }

export const requestPhoneVerificationEndpoint: Endpoint = {
  method: 'post',
  path: '/request-phone-verification',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const body = await readJsonBody<{ number?: unknown }>(req)

    const number =
      typeof body.number === 'string'
        ? normalizePhoneNumber(body.number, payload)
        : undefined

    if (!number) {
      return refusalResponse(
        400,
        'profile.refusals.invalidPhone',
        'That is not a valid phone number.',
      )
    }

    const rows = await listPhoneRows({ payload, req, userId: user.id })
    const row = rows.find((candidate) => candidate.number === number)

    if (!row) {
      return refusalResponse(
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
      return refusalResponse(
        503,
        'profile.refusals.textsNotSetUp',
        'Text messages are not set up on this site yet, so phone numbers cannot be verified here.',
      )
    }

    // shortcut: a read then a write, so parallel requests can each pass; an atomic counter if abuse shows it.
    const sendsKey = `profile:phone-otp:${user.id}`
    const now = Date.now()
    const last = await payload.kv.get<PhoneOtpSends>(sendsKey)
    const sameDay = last !== null && now - last.since < DAY_MS

    if (last && now - last.at < PHONE_OTP_COOLDOWN_MS) {
      return refusalResponse(
        429,
        'profile.refusals.codeSentRecently',
        'A code was sent recently. Wait a minute before asking for another.',
        { extra: { retryAfterMs: PHONE_OTP_COOLDOWN_MS - (now - last.at) } },
      )
    }

    // No `retryAfterMs`: the page counts that down as a cooldown.
    if (sameDay && last.count >= PHONE_OTP_DAILY_CAP) {
      return refusalResponse(
        429,
        'profile.refusals.tooManyCodesToday',
        'Too many codes were sent today. Try again tomorrow.',
      )
    }

    // Counted alike whether or not a text leaves, so the limits say nothing
    // about who holds the number.
    await payload.kv.set(sendsKey, {
      at: now,
      count: sameDay ? last.count + 1 : 1,
      since: sameDay ? last.since : now,
    })

    // Claim precheck. Under DB-enforced uniqueness another profile cannot
    // hold this number at all, so this only ever finds the caller; under a
    // "verified only" uniqueness variant it is the load-bearing gate, and it
    // costs one indexed query. Generic response either way: not an oracle
    // for "does someone else have this number".
    const claim = await findPhoneOwner({ number, payload, req })

    if (
      claim &&
      String(claim.owner.id) !== String(user.id) &&
      claim.row.verified
    ) {
      return Response.json({ ok: true })
    }

    const auth = authOf(payload)

    try {
      await auth.api.sendPhoneNumberOTP({ body: { phoneNumber: number } })
    } catch (error) {
      payload.logger.error(
        { err: error, userId: user.id },
        'request-phone-verification: sendPhoneNumberOTP failed',
      )

      return refusalResponse(
        502,
        'profile.refusals.codeNotSent',
        'Could not send a code right now. Try again in a minute.',
      )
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
