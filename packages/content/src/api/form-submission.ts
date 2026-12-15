import { getApiRoute } from '@pravahaone/shared'

/** What a submission came to: accepted, or refused with the server's body. */
export type FormSubmissionResult =
  | { ok: true }
  | { body: unknown; ok: false; status: number }

/**
 * Sends a form's answers to the form builder's submissions endpoint, in
 * the page's language, with the captcha token asked of a visitor and the
 * field no person fills (`assertCanSubmitForm` reads both). Throws only
 * when the request itself fails; a refusal is returned, with the body the
 * message is taken from.
 */
export const submitForm = async ({
  captchaToken,
  collection,
  data,
  form,
  honeypot = '',
  locale,
}: {
  captchaToken?: null | string
  /** The submissions collection's slug, the app's (`useSite().slugMap`). */
  collection: string
  /** The answers, by field name. */
  data: Record<string, unknown>
  /** The form's id. */
  form: number | string
  honeypot?: string
  /**
   * The page's language, which the submission records and its
   * acknowledgment is written in.
   */
  locale?: string
}): Promise<FormSubmissionResult> => {
  const query = locale ? `?locale=${encodeURIComponent(locale)}` : ''
  const response = await fetch(`${getApiRoute()}/${collection}${query}`, {
    body: JSON.stringify({
      form,
      submissionData: Object.entries(data).map(([field, value]) => ({
        field,
        value,
      })),
      website: honeypot,
    }),
    headers: {
      'Content-Type': 'application/json',
      ...(captchaToken ? { 'x-captcha-response': captchaToken } : {}),
    },
    method: 'POST',
  })
  const body: unknown = await response.json()
  return response.status >= 400
    ? { body, ok: false, status: response.status }
    : { ok: true }
}
