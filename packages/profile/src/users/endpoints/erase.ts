import { APIError, type Endpoint } from 'payload'

import { hasAnyPermission } from '../../access'
import { ErasureFailed, eraseAccount } from '../../account/erase-account'

// server-strings: staff — an admin erases a user from the admin panel

/**
 * The `POST /api/users/:id/erase` endpoint, which erases an account under
 * GDPR Article 17 (`eraseAccount`), which closing it does not. Calling it
 * again repeats only the clean-up.
 */
export const eraseEndpoint: Endpoint = {
  method: 'post',
  path: '/:id/erase',
  handler: async (req) => {
    const { payload, routeParams } = req
    const id = routeParams?.id as string | undefined

    // The narrowest permission: erasure cannot be undone.
    if (!hasAnyPermission(req, 'eraseUsers')) {
      throw new APIError('Only an admin may erase a user.', 403)
    }

    if (!id) throw new APIError('Missing user id.', 400)

    // The erasure is not atomic, so the phase reached is logged with its cause
    // and named in the answer. Only a holder of `eraseUsers` reaches here and
    // must act on the cause, so the 500 is public and carries the cause's
    // message; the stack is not sent.
    let result: Awaited<ReturnType<typeof eraseAccount>>
    try {
      result = await eraseAccount({ id, payload, req })
    } catch (error) {
      const phase = error instanceof ErasureFailed ? error.phase : 'load'
      payload.logger.error({
        err: error instanceof ErasureFailed ? error.cause : error,
        msg: `Erase FAILED during "${phase}": the profile may be PARTIALLY erased`,
        phase,
        userId: id,
      })

      const detail = error instanceof Error ? error.message : String(error)

      throw new APIError(
        `Erasure failed during "${phase}" and may be incomplete. Re-run once the cause is fixed: erase is idempotent.`,
        500,
        { detail, phase },
        true,
      )
    }

    if (!result) throw new APIError('User not found.', 404)

    // Each failed step was logged with its cause where it failed.
    if (result.failed.length > 0) {
      throw new APIError(
        `Erasure is incomplete: ${result.failed.join(', ')} failed. Re-run once the cause is fixed: erase is idempotent.`,
        500,
        { failed: result.failed },
        true,
      )
    }

    payload.logger.info({ msg: 'User erased under Article 17', userId: id })

    // answer: whether the erasure was already written, naming no account
    return Response.json(
      result.alreadyErased ? { alreadyErased: true, ok: true } : { ok: true },
    )
  },
}
