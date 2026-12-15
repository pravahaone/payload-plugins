import type { APIError, Payload, PayloadRequest } from 'payload'

import { createRefusalError, requireUser } from '@pravahaone/shared/payload'

import { getAuth } from '../auth/instance'
import { isSessionFresh } from '../auth/recent-sign-in'
import { getStrongSecondSteps } from '../auth/second-step'
import { attachRefusalData } from './refusals'

/** Wrong passwords or codes before a step-up locks. */
const MAX_ATTEMPTS = 5

/** How long a locked step-up stays locked. */
const LOCK_MS = 15 * 60 * 1000

type StepUpState = {
  stepUpAttempts?: null | number
  stepUpLockUntil?: null | string
}

const getStepUpState = async (
  payload: Payload,
  userId: number | string,
): Promise<StepUpState> =>
  ((await payload.db.findOne({
    collection: 'users',
    select: { stepUpAttempts: true, stepUpLockUntil: true },
    where: { id: { equals: userId } },
  })) ?? {}) as StepUpState

const getLockTimeLeft = (state: StepUpState): number =>
  state.stepUpLockUntil
    ? new Date(state.stepUpLockUntil).getTime() - Date.now()
    : 0

/**
 * Returns the 429 to throw for a locked step-up, with the time left where it is
 * known.
 */
export const createTooManyTriesError = (retryAfterMs?: number): APIError => {
  const refusal = createRefusalError(
    429,
    'profile.refusals.tooManyTries',
    'Too many wrong tries. Wait 15 minutes, then try again.',
  )
  return retryAfterMs === undefined
    ? refusal
    : attachRefusalData(refusal, { retryAfterMs })
}

/**
 * Returns the 429 for an account whose password-or-code step-up is locked, or
 * undefined. Better Auth's limiter never sees these checks, since the endpoints
 * call it in-process, so the count is the account's own and lives in its row,
 * where every server instance reads it.
 */
export const getStepUpLockError = async (
  payload: Payload,
  userId: number | string,
): Promise<APIError | undefined> => {
  const remaining = getLockTimeLeft(await getStepUpState(payload, userId))
  return remaining > 0 ? createTooManyTriesError(remaining) : undefined
}

/**
 * Counts one wrong password or code; the fifth locks the step-up for 15
 * minutes, and a lock that has run out starts the count again. Written outside
 * the request's transaction with an atomic increment, as Payload counts a
 * failed login, so wrong tries sent at once are all counted. They do not see
 * each other's lock, though: each read it before its check. So, as in Payload's
 * login, a try counted past the fifth returns true, to be answered as locked,
 * and a right answer reads the lock again after its check (`stepUp`,
 * `checkSecondStepCode`).
 *
 * Payload sets the count to one on each try that finds the lock run out, so
 * tries sent at once after a lock all set it to one and none locks. Here the
 * one try that still finds the old lock written clears it, and every try, that
 * one too, then adds one.
 */
export const countStepUpFailure = async (
  payload: Payload,
  userId: number | string,
): Promise<boolean> => {
  const state = await getStepUpState(payload, userId)
  if (state.stepUpLockUntil && getLockTimeLeft(state) <= 0) {
    await payload.db.updateOne({
      collection: 'users',
      data: { stepUpAttempts: 0, stepUpLockUntil: null },
      options: { atomic: true },
      returning: false,
      where: {
        and: [
          { id: { equals: userId } },
          { stepUpLockUntil: { equals: state.stepUpLockUntil } },
        ],
      },
    })
  }
  const updated = (await payload.db.updateOne({
    collection: 'users',
    data: { stepUpAttempts: { $inc: 1 } },
    select: { stepUpAttempts: true },
    where: { id: { equals: userId } },
  })) as StepUpState
  const attempts = updated.stepUpAttempts ?? 0
  if (attempts < MAX_ATTEMPTS) return false
  await payload.db.updateOne({
    collection: 'users',
    data: { stepUpLockUntil: new Date(Date.now() + LOCK_MS).toISOString() },
    returning: false,
    where: { id: { equals: userId } },
  })
  return attempts > MAX_ATTEMPTS
}

/** Clears the count after a step-up that passed. */
export const clearStepUpFailures = async (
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
 * Checks the step-up for a change to how an account is reached or recovered.
 * Where the caller takes a password (`typed`) and the account has one, that
 * password, counted against the lock above. Otherwise a sign-in within Better
 * Auth's `session.freshAge`, by whatever way the account has: an account with
 * no password is never asked for one. Throws the refusal, or returns once it
 * passes; the caller clears the count (`clearStepUpFailures`) when its own
 * checks have passed too. A wrong password is counted outside any transaction,
 * so the throw does not undo the count. A right one is refused still when wrong
 * ones sent with it locked the account while it was checked.
 */
export const stepUp = async (
  req: PayloadRequest,
  typed?: { password: string },
): Promise<void> => {
  const { payload } = req
  const user = requireUser(req, 'profile.refusals.signInRequired')

  const auth = getAuth(payload)
  const { internalAdapter, sessionConfig } = await auth.$context

  if (
    typed &&
    (await internalAdapter.findCredentialAccount(String(user.id)))?.password
  ) {
    if (!typed.password) {
      throw createRefusalError(
        400,
        'profile.refusals.passwordNeeded',
        'Enter your password to confirm this.',
      )
    }

    const locked = await getStepUpLockError(payload, user.id)
    if (locked) throw locked

    try {
      await auth.api.verifyPassword({
        body: { password: typed.password },
        headers: req.headers,
      })
    } catch {
      const pastLimit = await countStepUpFailure(payload, user.id)
      // Logged at info, not error: a wrong password is an ordinary mistake.
      payload.logger.info({ userId: user.id }, 'step-up: password check failed')

      // The same refusal as a right one's below, time left and all.
      if (pastLimit)
        throw (
          (await getStepUpLockError(payload, user.id)) ??
          createTooManyTriesError()
        )
      throw createRefusalError(
        400,
        'profile.refusals.passwordWrong',
        'That password was not right.',
      )
    }

    // The lock again, as Payload's login reads it after a right password.
    const lockedSince = await getStepUpLockError(payload, user.id)
    if (lockedSince) throw lockedSince
    return
  }

  const session = await auth.api.getSession({ headers: req.headers })
  if (session && isSessionFresh(session.session, sessionConfig.freshAge)) {
    return
  }

  throw createRefusalError(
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
 * refused, or undefined; the caller clears the count (`clearStepUpFailures`). A
 * right code is refused still when wrong ones sent with it locked the
 * account while it was checked.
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
  if (getLockTimeLeft(await getStepUpState(payload, userId)) > 0)
    return 'locked'

  const { api } = getAuth(payload)
  const { app } = await getStrongSecondSteps(payload, userId)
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
  if (accepted) {
    // The lock again, as Payload's login reads it after a right password.
    return getLockTimeLeft(await getStepUpState(payload, userId)) > 0
      ? 'locked'
      : undefined
  }

  const pastLimit = await countStepUpFailure(payload, userId)
  // Logged at info, not error: a wrong code is an ordinary mistake.
  payload.logger.info({ method, userId }, 'step-up: second-step code refused')
  return pastLimit ? 'locked' : 'codeWrong'
}
