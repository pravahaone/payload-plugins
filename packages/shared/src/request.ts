/** Payload's REST body for a failed write, field messages in `data.errors`. */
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
 * Payload's `routes.api` and the page's language. Unset, they are `/api`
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

/**
 * Returns the page's language as `configureRequests` set it, which every
 * request sends as `Accept-Language`.
 */
export const getConfiguredLanguage = (): string | undefined => settings.language

/** Returns the app's API route, on the origin the page is served from. */
// shortcut: same origin only; a client on another origin (the apps) needs a base, added when one does.
export const getApiRoute = (): string => settings.apiRoute

/** A refused request's parsed body, or null where none parsed. */
type Refused = null | PayloadErrorBody

/** A request that was carried out, or refused with the body for the page. */
export type Outcome<T = undefined> =
  | { ok: false; refused: Refused }
  | { ok: true; result: T }

type Method = 'DELETE' | 'GET' | 'PATCH' | 'POST' | 'PUT'

/** Returns the `Accept-Language` header where a language was set. */
const getLanguageHeaders = (): Record<string, string> =>
  settings.language ? { 'Accept-Language': settings.language } : {}

const buildRequestInit = (
  method: Method,
  body: unknown,
  signal?: AbortSignal,
  headers: Record<string, string> = {},
): RequestInit =>
  body === undefined
    ? {
        credentials: 'include',
        headers: { ...getLanguageHeaders(), ...headers },
        method,
        signal,
      }
    : {
        body: JSON.stringify(body),
        credentials: 'include',
        headers: {
          ...getLanguageHeaders(),
          'Content-Type': 'application/json',
          ...headers,
        },
        method,
        signal,
      }

/**
 * Sends one request, with a JSON body where it takes one, and returns the
 * parsed body when the server carried it out, or, when it refused, that
 * body for the refusal helpers. A network failure throws, as `fetch` does,
 * for the caller to say the server was unreachable; so does an aborted
 * request, for a newer one to replace it.
 */
export const postJson = async <T>(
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
    `${getApiRoute()}${path}`,
    buildRequestInit(method, body, signal, headers),
  )
  const parsed = (await response.json().catch(() => null)) as null | T
  return response.ok
    ? { ok: true, result: parsed as T }
    : { ok: false, refused: parsed as Refused }
}

/**
 * Reads `path` as the signed-in person; returns null where the server did
 * not answer well.
 */
export const fetchJson = async <T>(path: string): Promise<null | T> => {
  const response = await fetch(
    `${getApiRoute()}${path}`,
    buildRequestInit('GET', undefined),
  )
  return response.ok ? ((await response.json()) as T) : null
}

/**
 * Reads a collection's documents, or returns null where the server did not
 * answer well, so a list a page already shows is kept.
 */
export const fetchDocuments = async <T>(path: string): Promise<null | T[]> => {
  const page = await fetchJson<{ docs?: T[] }>(path)
  return page ? (page.docs ?? []) : null
}

/**
 * Returns a read's answer for a query, or throws where the server did not
 * answer well, so the query keeps the result it shows and tries again.
 */
export const requireFetchResult = async <T>(
  reading: Promise<null | T>,
): Promise<T> => {
  const answer = await reading
  if (answer === null) throw new Error('The server did not answer the read.')
  return answer
}
