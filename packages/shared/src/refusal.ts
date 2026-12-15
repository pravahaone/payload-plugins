/**
 * What a server refused, as the message key and values the page words it
 * by. An endpoint or hook answers with its English sentence, for the log
 * and the admin panel, as Payload's own endpoints do, and beside it this
 * refusal: at `refusal` in an endpoint's own JSON (`createRefusalResponse`),
 * or in an `APIError`'s `data` (`createRefusalError`), read back as
 * `errors[0].data.refusal`. A validator returns only a sentence, which the
 * page maps to a message key (`formatRefusalMessage`'s `sentences`).
 */
export type Refusal = {
  /** The whole message key, such as `profile.refusals.notYourNumber`. */
  key: string
  values?: Record<string, number | string>
}

/** `useTranslations()` with no namespace, or anything shaped like it. */
export type RefusalTranslator = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the keys of every module's messages; the caller's translator is typed by its app
  (key: any, values?: any): string
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- as above
  has: (key: any) => boolean
}

type Body = {
  errors?: {
    data?: {
      errors?: { message?: unknown }[]
      refusal?: unknown
    } | null
    message?: unknown
  }[]
  refusal?: unknown
}

const isRefusal = (value: unknown): value is Refusal =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Refusal).key === 'string'

/** Returns the refusal a response body names, wherever it is, or null. */
export const getRefusal = (body: unknown): null | Refusal => {
  if (typeof body !== 'object' || body === null) return null

  const { errors, refusal } = body as Body
  if (isRefusal(refusal)) return refusal

  const carried = errors?.[0]?.data?.refusal
  return isRefusal(carried) ? carried : null
}

/** Returns the sentence a field validator refused with, or null. */
const getFieldSentence = (body: unknown): null | string => {
  if (typeof body !== 'object' || body === null) return null

  const sentence = (body as Body).errors?.[0]?.data?.errors?.[0]?.message
  return typeof sentence === 'string' ? sentence : null
}

/**
 * Returns the message for a failed request: the refusal's message, else the
 * message `sentences` gives a validator's sentence, else `fallback`; never
 * the server's text.
 */
export const formatRefusalMessage = ({
  body,
  fallback,
  sentences = {},
  t,
}: {
  body: unknown
  fallback: string
  /** A field validator's sentence to the message key that words it. */
  sentences?: Readonly<Record<string, string>>
  t: RefusalTranslator
}): string => {
  const refusal = getRefusal(body)
  if (refusal) {
    return t.has(refusal.key) ? t(refusal.key, refusal.values) : fallback
  }

  const sentence = getFieldSentence(body)
  const key = sentence === null ? undefined : sentences[sentence]

  return key && t.has(key) ? t(key) : fallback
}
