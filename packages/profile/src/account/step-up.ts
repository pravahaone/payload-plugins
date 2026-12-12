import type { Payload, PayloadRequest } from 'payload'

import { refusalResponse, signInRequired } from '@pravahaone/shared/payload'

import { authOf } from '../auth/instance'
import { signedInRecently } from '../auth/recent-sign-in'
import { hasStrongSecondStep } from '../auth/second-step'

/** Wrong passwords or codes before a step-up locks. */
const MAX_ATTEMPTS = 5

/** How long a locked step-up stays locked. */
const LOCK_MS = 15 * 60 * 1000

type StepUpState = {
  stepUpAttempts?: null | number
  stepUpLockUntil?: null | string
}

const stateOf = async (
  payload: Payload,
  userId: number | string,
): Promise<StepUpState> =>
  ((await payload.db.findOne({
    collection: 'users',
    select: { stepUpAttempts: true, stepUpLockUntil: true },
    where: { id: { equals: userId } },
  })) ?? {}) as StepUpState

const lockedFor = (state: StepUpState): number =>
  state.stepUpLockUntil
    ? new Date(state.stepUpLockUntil).getTime() - Date.now()
    : 0

/** The 429 for a locked step-up, with the time left where it is known. */
export const tooManyTries = (retryAfterMs?: number): Response =>
  refusalResponse(
    429,
    'profile.refusals.tooManyTries',
    'Too many wrong tries. Wait 15 minutes, then try again.',
    retryAfterMs === undefined ? undefined : { extra: { retryAfterMs } },
  )

/**
 * Returns the 429 for an account whose password-or-code step-up is locked, or
 * undefined. Better Auth's limiter never sees these checks, since the endpoints
 * call it in-process, so the count is the account's own and lives in its row,
 * where every server instance reads it.
 */
export const stepUpLocked = async (
  payload: Payload,
  userId: number | string,
): Promise<Response | undefined> => {
  const remaining = lockedFor(await stateOf(payload, userId))
  return remaining > 0 ? tooManyTries(remaining) : undefined
}

/**
 * Counts one wrong password or code; the fifth locks the step-up for 15
 * minutes, and a lock that has run out starts the count again. Written
 * outside the request's transaction with an atomic increment, as Payload
 * counts a failed login, so parallel guesses see each other.
 */
export const failStepUp = async (
  payload: Payload,
  userId: number | string,
): Promise<void> => {
  const state = await stateOf(payload, userId)
  const lapsed = Boolean(state.stepUpLockUntil) && lockedFor(state) <= 0
  const updated = (await payload.db.updateOne({
    collection: 'users',
    data: lapsed
      ? { stepUpAttempts: 1, stepUpLockUntil: null }
      : { stepUpAttempts: { $inc: 1 } },
    select: { stepUpAttempts: true },
    where: { id: { equals: userId } },
  })) as StepUpState
  if ((updated.stepUpAttempts ?? 0) < MAX_ATTEMPTS) return
  await payload.db.updateOne({
    collection: 'users',
    data: { stepUpLockUntil: new Date(Date.now() + LOCK_MS).toISOString() },
    returning: false,
    where: { id: { equals: userId } },
  })
}

/** Clears the count after a step-up that passed. */
export const passStepUp = async (
  payload: Payload,
  userId: number | string,
): Promise<void> => {
  await payload.db.updateOne({
    collection: 'users',
    data: { stepUpAttempts: 0, stepUpLockUntil: null },
    returning: false,
    where: { id: { equals: userId } },
  })
}

/**
 * The step-up for a change to how an account is reached or recovered. Where
 * the caller takes a password (`typed`) and the account has one, that
 * password, counted against the lock above. Otherwise a sign-in within
 * Better Auth's `session.freshAge`, by whatever way the account has: an
 * account with no password is never asked for one. Returns the refusal, or
 * undefined once it passes; the caller clears the count (`passStepUp`) when
 * its own checks have passed too.
 */
export const stepUp = async (
  req: PayloadRequest,
  typed?: { password: string },
): Promise<Response | undefined> => {
  const { payload, user } = req
  if (!user) return signInRequired('profile.refusals.signInRequired')

  const auth = authOf(payload)
  const { internalAdapter, sessionConfig } = await auth.$context

  if (
    typed &&
    (await internalAdapter.findCredentialAccount(String(user.id)))?.password
  ) {
    if (!typed.password) {
      return refusalResponse(
        400,
        'profile.refusals.passwordNeeded',
        'Enter your password to confirm this.',
      )
    }

    const locked = await stepUpLocked(payload, user.id)
    if (locked) return locked

    try {
      await auth.api.verifyPassword({
        body: { password: typed.password },
        headers: req.headers,
      })
    } catch {
      await failStepUp(payload, user.id)
      // Logged at info, not error: a wrong password is an ordinary mistake.
      payload.logger.info({ userId: user.id }, 'step-up: password check failed')

      return refusalResponse(
        400,
        'profile.refusals.passwordWrong',
        'That password was not right.',
      )
    }

    return undefined
  }

  const session = await auth.api.getSession({ headers: req.headers })
  if (session && signedInRecently(session.session, sessionConfig.freshAge)) {
    return undefined
  }

  return refusalResponse(
    403,
    'profile.refusals.signInAgain',
    'For your security, sign in again to continue.',
  )
}

/** Why {@link checkSecondStepCode} refused a code. */
export type CodeRefusal = 'codeNeeded' | 'codeWrong' | 'locked'

/**
 * Checks a current second-step code before a sensitive change: closing the
 * account, turning two-step off, or replacing the app. `body.method` says
 * where the code comes from (`'totp'`, `'backup'` or `'otp'`); without it,
 * the app where the account has one, else the emailed code. Returns why it
 * refused, or undefined; the caller clears the count (`passStepUp`).
 *
 * An app code counts only from a confirmed app: Better Auth's verify route
 * would confirm an unconfirmed one. An emailed code is refused where the
 * mailbox alone is (`secondStepPlugin`). Called with a full session, those
 * routes count no tries, so a wrong code counts toward the lock above.
 */
export const checkSecondStepCode = async (
  payload: Payload,
  userId: number | string,
  { body, headers }: { body?: Record<string, unknown>; headers: Headers },
): Promise<CodeRefusal | undefined> => {
  const code = typeof body?.code === 'string' ? body.code.trim() : ''
  if (!code) return 'codeNeeded'
  if (lockedFor(await stateOf(payload, userId)) > 0) return 'locked'

  const { api } = authOf(payload)
  const { app } = await hasStrongSecondStep(payload, userId)
  const asked = body?.method
  const method =
    asked === 'backup' || asked === 'otp' || asked === 'totp'
      ? asked
      : app
        ? 'totp'
        : 'otp'
  const verify =
    method === 'backup'
      ? api.verifyBackupCode
      : method === 'otp'
        ? api.verifyTwoFactorOTP
        : app
          ? api.verifyTOTP
          : undefined
  const accepted = verify
    ? await verify({ body: { code }, headers }).then(
        () => true,
        () => false,
      )
    : false
  if (accepted) return undefined

  await failStepUp(payload, userId)
  // Logged at info, not error: a wrong code is an ordinary mistake.
  payload.logger.info({ method, userId }, 'step-up: second-step code refused')
  return 'codeWrong'
}
