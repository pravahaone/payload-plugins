import type { Endpoint } from 'payload'

import { getMessagingOptions } from '@pravahaone/payload-messaging/server'
import {
  readJsonBody,
  createRefusalError,
  requireUser,
} from '@pravahaone/shared/payload'

import {
  clearAccountDeletionRequest,
  issueAccountDeletionToken,
  sendAccountDeletionConfirmationEmail,
} from '../../account/account-deletion'
import { isRevertLinkLive } from '../../account/email-change-revert'
import { makeErrorPublic } from '../../account/refusals'
import {
  checkSecondStepCode,
  clearStepUpFailures,
  stepUp,
  createTooManyTriesError,
} from '../../account/step-up'
import { listEmailRows } from '../../account/user-emails'
import { getStrongSecondSteps } from '../../auth/second-step'
import { needsSecondStepCode } from '../../lib/needs-second-step-code'

/**
 * The `POST /api/users/request-account-deletion` endpoint, the first step of
 * closing one's own account: the caller proves they hold the account now
 * (password, and a second-factor code where one is enrolled) before a
 * confirmation link is emailed.
 *
 * Step-up (`stepUp`): the password where the account has one, else a recent
 * sign-in, then the second-step code where two-step is on by an app or by
 * the emailed code (`checkSecondStepCode`, as turning two-step off asks it).
 * Five wrong passwords or codes lock both for 15 minutes.
 */
export const requestAccountDeletionEndpoint: Endpoint = {
  method: 'post',
  path: '/request-account-deletion',
  handler: async (req) => {
    const { payload } = req
    const user = requireUser(req, 'profile.refusals.signInRequired')

    const body = await readJsonBody<Record<string, unknown>>(req)
    const password = typeof body.password === 'string' ? body.password : ''

    // Closing would end the undo link the old address holds.
    if (
      isRevertLinkLive(await listEmailRows({ payload, req, userId: user.id }))
    ) {
      throw createRefusalError(
        409,
        'profile.refusals.undoLinkHoldsClosing',
        'A link to undo a recent email address change is still live. The account can be closed once it expires.',
      )
    }

    await stepUp(req, { password })

    // `twoFactorEnabled` is a Better Auth core field appended to `users` and
    // not always reflected in the generated Payload type.
    const twoFactorEnabled = Boolean(
      (user as unknown as { twoFactorEnabled?: boolean }).twoFactorEnabled,
    )

    const steps = await getStrongSecondSteps(payload, user.id)
    if (needsSecondStepCode({ ...steps, twoFactorEnabled })) {
      const codeRefused = await checkSecondStepCode(payload, user.id, {
        body,
        headers: req.headers,
      })
      if (codeRefused === 'codeNeeded') {
        throw createRefusalError(
          400,
          'profile.refusals.secondFactorNeeded',
          'Enter a code from your second-factor method to confirm this.',
        )
      }
      if (codeRefused === 'locked') throw createTooManyTriesError()
      if (codeRefused) {
        throw createRefusalError(
          400,
          'profile.refusals.codeRejected',
          'That code was not accepted.',
        )
      }
    }
    await clearStepUpFailures(payload, user.id)

    if (typeof user.email !== 'string' || !user.email) {
      throw makeErrorPublic(
        createRefusalError(
          500,
          'profile.refusals.confirmationNotSent',
          'Could not send a confirmation email.',
        ),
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
      if (!getMessagingOptions(payload).mail.sink) {
        try {
          await clearAccountDeletionRequest({ payload, req, userId: user.id })
        } catch (clearError) {
          payload.logger.error(
            { err: clearError, userId: user.id },
            'request-account-deletion: failed clearing the token after a failed send',
          )
        }
      }

      throw makeErrorPublic(
        createRefusalError(
          500,
          'profile.refusals.confirmationNotSent',
          'Could not send a confirmation email. Try again.',
        ),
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
