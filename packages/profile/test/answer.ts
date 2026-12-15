import { APIError } from 'payload'

/**
 * An endpoint's answer as Payload's REST layer gives it: a thrown `APIError`
 * becomes `{ errors: [{ message, data }] }` with its status, and one that is
 * not public, a 500's by default, says only "Something went wrong.", as
 * `routeError` does.
 */
export const getAnswer = async (
  answering: Promise<Response> | Response,
): Promise<Response> => {
  try {
    return await answering
  } catch (error) {
    if (!(error instanceof APIError)) throw error
    const row = !error.isPublic
      ? { message: 'Something went wrong.' }
      : error.data
        ? { data: error.data, message: error.message }
        : { message: error.message }
    return Response.json({ errors: [row] }, { status: error.status })
  }
}
