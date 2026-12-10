import type { Endpoint } from 'payload'

import { messagingOptions } from '@pravahaone/payload-messaging/server'
import {
  readJsonBody,
  refusalResponse,
  signInRequired,
} from '@pravahaone/shared/payload'

import {
  clearAccountDeletionRequest,
  issueAccountDeletionToken,
  sendAccountDeletionConfirmationEmail,
} from '../../account/account-deletion'
import { undoLinkLive } from '../../account/email-change-revert'
import { failStepUp, passStepUp, stepUp } from '../../account/step-up'
import { listEmailRows } from '../../account/user-emails'
import { authOf } from '../../auth/instance'

/**
 * `POST /api/users/request-account-deletion`: the first gate of
 * self-service account closure: prove you still are this account, right now
 * (password, and a second-factor code if one is enrolled), before a
 * confirmation link is mailed. `account/account-deletion.ts` explains why
 * the emailed link is a separate, second gate.
 *
 * Step-up (`stepUp`): the password where the account has one, else a recent
 * sign-in. Five wrong passwords or codes lock both for 15 minutes
 * (`account/step-up.ts`).
 *
 * Second-factor step-up: `auth.api.verifyTOTP`, `verifyTwoFactorOTP` and
 * `verifyBackupCode` are called the same in-process way. When a request
 * already carries a full session, as here, each of those Better Auth
 * endpoints takes its "already authenticated" branch, which checks the
 * submitted code against the stored secret and returns success without
 * creating a new session or requiring the pending-sign-in two-factor cookie
 * that the sign-in challenge depends on. That is what makes them safe as a
 * step-up from an ordinary authenticated request.
 */
export const requestAccountDeletionEndpoint: Endpoint = {
  method: 'post',
  path: '/request-account-deletion',
  handler: async (req) => {
    const { payload, user } = req

    if (!user) {
      return signInRequired('profile.refusals.signInRequired')
    }

    const body = await readJsonBody<{
      code?: unknown
      method?: unknown
      password?: unknown
    }>(req)

    const password = typeof body.password === 'string' ? body.password : ''
    const method =
      body.method === 'totp' ||
      body.method === 'otp' ||
      body.method === 'backup'
        ? body.method
        : undefined
    const code = typeof body.code === 'string' ? body.code : ''

    // Closing would end the undo link the old address holds.
    if (undoLinkLive(await listEmailRows({ payload, req, userId: user.id }))) {
      return refusalResponse(
        409,
        'profile.refusals.undoLinkHoldsClosing',
        'A link to undo a recent email address change is still live. The account can be closed once it expires.',
      )
    }

    const refused = await stepUp(req, { password })
    if (refused) return refused

    const auth = authOf(payload)

    // `twoFactorEnabled` is a Better Auth core field appended to `users` and
    // not always reflected in the generated Payload type.
    const twoFactorEnabled = Boolean(
      (user as unknown as { twoFactorEnabled?: boolean }).twoFactorEnabled,
    )

    if (twoFactorEnabled) {
      if (!method || !code) {
        return refusalResponse(
          400,
          'profile.refusals.secondFactorNeeded',
          'Enter a code from your second-factor method to confirm this.',
        )
      }

      try {
        if (method === 'totp') {
          await auth.api.verifyTOTP({ body: { code }, headers: req.headers })
        } else if (method === 'otp') {
          await auth.api.verifyTwoFactorOTP({
            body: { code },
            headers: req.headers,
          })
        } else {
          await auth.api.verifyBackupCode({
            body: { code },
            headers: req.headers,
          })
        }
      } catch {
        await failStepUp(payload, user.id)
        payload.logger.info(
          { method, userId: user.id },
          'request-account-deletion: step-up second-factor check failed',
        )

        return refusalResponse(
          400,
          'profile.refusals.codeRejected',
          'That code was not accepted.',
        )
      }
    }
    await passStepUp(payload, user.id)

    if (typeof user.email !== 'string' || !user.email) {
      return refusalResponse(
        500,
        'profile.refusals.confirmationNotSent',
        'Could not send a confirmation email.',
      )
    }

    const token = await issueAccountDeletionToken({
      payload,
      req,
      userId: user.id,
    })

    try {
      await sendAccountDeletionConfirmationEmail({
        payload,
        to: user.email,
        token,
      })
    } catch (error) {
      payload.logger.error(
        { err: error, userId: user.id },
        'request-account-deletion: failed sending the confirmation email',
      )

      // The token is already set. Without the messaging plugin's
      // `mail.sink`, nobody can have received the link, so it is cleared;
      // with it, the sink wrote the email to disk first, so a developer can
      // still use the link. Best-effort: if the clear fails, the caller sees
      // the real error below, and a later request sets a new token.
      if (!messagingOptions(payload).mail.sink) {
        try {
          await clearAccountDeletionRequest({ payload, req, userId: user.id })
        } catch (clearError) {
          payload.logger.error(
            { err: clearError, userId: user.id },
            'request-account-deletion: failed clearing the token after a failed send',
          )
        }
      }

      return refusalResponse(
        500,
        'profile.refusals.confirmationNotSent',
        'Could not send a confirmation email. Try again.',
      )
    }

    try {
      await payload.create({
        collection: 'user-journal',
        data: {
          detail:
            'Self-service closure requested from the account page. Password' +
            (twoFactorEnabled ? ' and second-factor code' : '') +
            ' confirmed; awaiting the emailed confirmation link.',
          event: 'closure-requested',
          user: user.id,
        },
        depth: 0,
        overrideAccess: true,
        req,
      })
    } catch (error) {
      // Logged, not fatal: the token is set and the email sent, and the
      // journal entry is a record of the request, not a precondition.
      payload.logger.error(
        { err: error, userId: user.id },
        'request-account-deletion: failed writing the journal entry',
      )
    }

    return Response.json({ ok: true })
  },
}
