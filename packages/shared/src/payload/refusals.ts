import { addDataAndFileToRequest, APIError, type PayloadRequest } from 'payload'

import type { Refusal } from '../refusal'

/**
 * Returns an `APIError` that carries a {@link Refusal}: the English sentence
 * for the log and the admin panel, and the key the page words it by.
 */
export const createRefusalError = (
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
 * Returns the same refusal as a JSON `Response`: `field` is where callers
 * read the sentence, `extra` the rest of the body (such as `retryAfterMs`).
 */
export const createRefusalResponse = (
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
 * Returns the request's user, or throws a 401 refusal with the plugin's
 * message `key` (`<plugin>.refusals.signInRequired`).
 */
export const requireUser = (
  req: Pick<PayloadRequest, 'user'>,
  key: string,
): NonNullable<PayloadRequest['user']> => {
  if (!req.user) throw createRefusalError(401, key, SIGN_IN)
  return req.user
}

/** Returns the sign-in refusal as a `Response` (`createRefusalResponse`). */
export const createSignInRequiredResponse = (
  key: string,
  options?: Parameters<typeof createRefusalResponse>[3],
): Response => createRefusalResponse(401, key, SIGN_IN, options)

/**
 * Returns an endpoint's JSON body as an object, read once by Payload's
 * reader, and only under `Content-Type: application/json` (`postJson` sets
 * it): bad JSON is a 400, a file a 415, anything else (no header) `{}`.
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
