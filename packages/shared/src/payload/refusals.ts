import { addDataAndFileToRequest, APIError, type PayloadRequest } from 'payload'

import type { Refusal } from '../refusal'

/**
 * The server's half of a refusal (`../refusal.ts` has the rule): the English
 * sentence for the log and the admin, and the message key the page words it by.
 *
 *     throw refuse(404, 'profile.refusals.notYourNumber',
 *       'That number is not on your account.')
 */
export const refuse = (
  status: number,
  key: string,
  sentence: string,
  values?: Refusal['values'],
): APIError<{ refusal: Refusal }> =>
  // server-string: this is the constructor that sends the key beside it
  new APIError(sentence, status, {
    refusal: { key, ...(values ? { values } : {}) },
  })

/**
 * The same for an endpoint that answers with its own JSON: `field` is where its
 * callers read the sentence, `extra` the rest of the body (`retryAfterMs`).
 */
export const refusalResponse = (
  status: number,
  key: string,
  sentence: string,
  {
    extra,
    field = 'message',
    values,
  }: {
    extra?: Record<string, unknown>
    field?: 'error' | 'message'
    values?: Refusal['values']
  } = {},
): Response =>
  // answer: a refusal: its sentence, its key and values, and the plain values its caller names in `extra`
  Response.json(
    {
      ...extra,
      [field]: sentence,
      refusal: { key, ...(values ? { values } : {}) },
    },
    { status },
  )

const SIGN_IN = 'You must be signed in.'

/**
 * The request's user, or a thrown 401 worded by the module's message `key`
 * (`<module>.refusals.signInRequired`), answered as `errors[0].data.refusal`.
 */
export const requireUser = (
  req: Pick<PayloadRequest, 'user'>,
  key: string,
): NonNullable<PayloadRequest['user']> => {
  if (!req.user) throw refuse(401, key, SIGN_IN)
  return req.user
}

/** The same refusal, for an endpoint that answers with its own JSON (`refusalResponse`). */
export const signInRequired = (
  key: string,
  options?: Parameters<typeof refusalResponse>[3],
): Response => refusalResponse(401, key, SIGN_IN, options)

/**
 * An endpoint's JSON body as an object, read once by Payload's reader, only
 * under `Content-Type: application/json` (`send` sets it): bad JSON
 * is its 400, a file a 415, anything else (no header included) `{}`.
 */
export const readJsonBody = async <T extends object = Record<string, unknown>>(
  req: PayloadRequest,
): Promise<Partial<T>> => {
  if (req.data === undefined) await addDataAndFileToRequest(req)
  if (req.file || req.files) {
    // server-string: no page sends a file to an endpoint that reads JSON
    throw new APIError('This takes a JSON body, not a file.', 415)
  }
  const body: unknown = req.data
  return body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Partial<T>)
    : {}
}
