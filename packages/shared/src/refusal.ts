/**
 * A server names what it refused and the page words it: an
 * endpoint or hook answers with its English sentence, for the log and the
 * admin, as Payload's own endpoints do, and beside it the message key and
 * values the page words the refusal by. An endpoint with its
 * own JSON puts it at `refusal` (`refusalResponse`); an `APIError` carries it
 * in `data` (`refuse`), returned as `errors[0].data.refusal`. Both are at
 * `@pravahaone/shared/payload`; this is the half a page may import. A validator
 * returns only a sentence, so its sentences are constants the page imports,
 * mapped to messages by the module that owns the page (`sentences` below).
 */
export type Refusal = {
  /** The whole message key, namespace included: `profile.refusals.notYourNumber`. */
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

/** The refusal a response body names, wherever it traveled, or null. */
export const refusalOf = (body: unknown): null | Refusal => {
  if (typeof body !== 'object' || body === null) return null

  const { errors, refusal } = body as Body
  if (isRefusal(refusal)) return refusal

  const carried = errors?.[0]?.data?.refusal
  return isRefusal(carried) ? carried : null
}

/** The sentence a field validator refused with, or null. */
const fieldSentenceOf = (body: unknown): null | string => {
  if (typeof body !== 'object' || body === null) return null

  const sentence = (body as Body).errors?.[0]?.data?.errors?.[0]?.message
  return typeof sentence === 'string' ? sentence : null
}

/**
 * Returns the message for a failed request: the refusal's message, else the
 * message `sentences` gives a validator's sentence, else `fallback`; never
 * the server's text.
 */
export const refusalMessage = ({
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
  const refusal = refusalOf(body)
  if (refusal) {
    return t.has(refusal.key) ? t(refusal.key, refusal.values) : fallback
  }

  const sentence = fieldSentenceOf(body)
  const key = sentence === null ? undefined : sentences[sentence]

  return key && t.has(key) ? t(key) : fallback
}
