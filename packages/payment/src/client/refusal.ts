/**
 * The sentence an inbox endpoint refused with, from Payload's error body
 * (`{ errors: [{ message }] }`). The inbox is worked in the panel's
 * language, so its refusals are English sentences the panel shows as they
 * are (message keys are for the site's pages).
 */
export const refusalOf = (body: unknown): null | string => {
  const errors = (body as { errors?: { message?: unknown }[] } | null)?.errors
  const message = errors?.[0]?.message
  return typeof message === 'string' && message ? message : null
}
