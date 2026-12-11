import type { Endpoint } from 'payload'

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
      return Response.json(
        { error: 'Only an admin may erase a user.' },
        { status: 403 },
      )
    }

    if (!id)
      return Response.json({ error: 'Missing user id.' }, { status: 400 })

    // The erasure is not atomic, and Payload's REST layer masks and does not
    // log a throw that escapes a handler, so the phase reached is reported.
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

      // Only an admin reaches here and must act on the cause, so the
      // message is returned; the stack is not.
      const detail = error instanceof Error ? error.message : String(error)

      return Response.json(
        {
          error: `Erasure failed during "${phase}" and may be incomplete. Re-run once the cause is fixed — erase is idempotent.`,
          detail,
          phase,
        },
        { status: 500 },
      )
    }

    if (!result) {
      return Response.json({ error: 'User not found.' }, { status: 404 })
    }

    if (result.failed.length > 0) {
      return Response.json(
        {
          error: `Erasure is incomplete: ${result.failed.join(', ')} failed. Re-run once the cause is fixed — erase is idempotent.`,
          failed: result.failed,
        },
        { status: 500 },
      )
    }

    payload.logger.info({ msg: 'User erased under Article 17', userId: id })

    // answer: whether the erasure was already written, naming no account
    return Response.json(
      result.alreadyErased ? { alreadyErased: true, ok: true } : { ok: true },
    )
  },
}
