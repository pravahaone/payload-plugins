/** Payload's REST body for a failed write: a generic `message`, the field messages in `data.errors`. */
type PayloadErrorBody = {
  errors?: {
    data?: {
      errors?: { field?: string; message?: string; path?: string }[]
    }
    message?: string
  }[]
}

/** What every request on the page goes out with. */
const settings: { apiRoute: string; language?: string } = { apiRoute: '/api' }

/**
 * Sets, in the browser, what every request on the page goes out with:
 * Payload's `routes.api` and the page's language, which the site's
 * provider knows, as ecommerce's provider takes `apiRoute`. Unset, `/api`
 * and the browser's own language.
 */
export const configureRequests = ({
  apiRoute,
  language,
}: {
  apiRoute?: string
  language?: string
}): void => {
  settings.apiRoute = apiRoute || '/api'
  settings.language = language || undefined
}

/** The page's language as `configureRequests` was given it: what every request sends as `Accept-Language`. */
export const requestLanguage = (): string | undefined => settings.language

/** The site's API, on the origin the page is served from. */
// shortcut: same origin only; a client on another origin (the apps) needs a base, added when one does.
export const api = (): string => settings.apiRoute

/** What a refused request answered with, as the refusal helpers read it: the parsed body, or nothing where none parsed. */
type Refused = null | PayloadErrorBody

/** A request that was carried out, or refused with the body for the page to word. */
export type Outcome<T = undefined> =
  | { ok: false; refused: Refused }
  | { ok: true; result: T }

type Method = 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT'

/** The page's language, where one was set, for Payload's own messages. */
const language = (): Record<string, string> =>
  settings.language ? { 'Accept-Language': settings.language } : {}

const init = (
  method: Method,
  body: unknown,
  signal?: AbortSignal,
  headers: Record<string, string> = {},
): RequestInit =>
  body === undefined
    ? {
        credentials: 'include',
        headers: { ...language(), ...headers },
        method,
        signal,
      }
    : {
        body: JSON.stringify(body),
        credentials: 'include',
        headers: {
          ...language(),
          'Content-Type': 'application/json',
          ...headers,
        },
        method,
        signal,
      }

/**
 * One request, with a JSON body where it takes one: the parsed body when the
 * server carried it out, or, when it refused, that body for the refusal
 * helpers. A network failure throws, as `fetch` does, for the caller to say
 * the server was unreachable; so does an aborted request, for a newer one
 * to replace it.
 */
export const send = async <T>(
  path: string,
  method: Method,
  body?: unknown,
  {
    headers,
    signal,
  }: {
    /** Beside the request's own, such as a captcha's token. */
    headers?: Record<string, string>
    signal?: AbortSignal
  } = {},
): Promise<Outcome<T>> => {
  const response = await fetch(
    `${api()}${path}`,
    init(method, body, signal, headers),
  )
  const parsed = (await response.json().catch(() => null)) as null | T
  return response.ok
    ? { ok: true, result: parsed as T }
    : { ok: false, refused: parsed as Refused }
}

/** A read as the signed-in person, or nothing where the server did not answer well. */
export const read = async <T>(path: string): Promise<null | T> => {
  const response = await fetch(`${api()}${path}`, init('GET', undefined))
  return response.ok ? ((await response.json()) as T) : null
}

/** A collection read: the documents, or nothing where the server did not answer well, so a list a page already shows is kept. */
export const docsOf = async <T>(path: string): Promise<null | T[]> => {
  const page = await read<{ docs?: T[] }>(path)
  return page ? (page.docs ?? []) : null
}

/**
 * A read as a query takes it: the answer, or a throw where the server did not
 * answer well, so the query keeps the result it already shows and tries again.
 */
export const answered = async <T>(reading: Promise<null | T>): Promise<T> => {
  const answer = await reading
  if (answer === null) throw new Error('The server did not answer the read.')
  return answer
}
