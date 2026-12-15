import { TranslationServiceClient } from '@google-cloud/translate'
import { decodeHTML } from 'entities'
import { escapeText } from 'entities/escape'

import { hasRunMarkers, RUN_MARKERS } from '../markers'
import type { TranslationProvider } from './types'

/** The options of {@link googleCloudTranslate}. */
export type GoogleCloudTranslateOptions = {
  /**
   * A service-account key, as the JSON object or its text, which an app
   * keeps as one line in its environment so the same value works locally,
   * on Vercel and in a container.
   * @default Application Default Credentials, which an app on Google Cloud has
   */
  credentials?: Record<string, unknown> | string
  /** The Google Cloud project; Cloud Translation v3 needs one. */
  projectId: string
}

/** Parses the key's text; blank is none, and text that is not JSON throws. */
const parsedKey = (text: string): Record<string, unknown> | undefined => {
  if (!text.trim()) return undefined
  try {
    return JSON.parse(text) as Record<string, unknown>
  } catch {
    throw new Error(
      'googleCloudTranslate: the credentials are not JSON; they must be the service-account key as one line of JSON.',
    )
  }
}

// Plain text needs no region, so it uses the global endpoint.
const location = 'global'

/** `translateText`'s limits: 1024 texts and 30,000 code points a request. */
const MOST_TEXTS = 1024
const MOST_CODE_POINTS = 30_000

/**
 * Splits the texts' indices, in order, into requests within the limits; a
 * text longer than the limit goes in a request of its own.
 */
const getRequests = (
  texts: readonly string[],
  indices: number[],
): number[][] => {
  const requests: number[][] = []
  let current: number[] = []
  let size = 0
  for (const index of indices) {
    const length = [...texts[index]!].length
    if (
      current.length > 0 &&
      (current.length === MOST_TEXTS || size + length > MOST_CODE_POINTS)
    ) {
      requests.push(current)
      current = []
      size = 0
    }
    current.push(index)
    size += length
  }
  if (current.length > 0) requests.push(current)
  return requests
}

/**
 * Escapes a text with run markers as HTML, each marker in
 * `<span translate="no">`, which Cloud Translation documents as the way to
 * leave something untranslated; it keeps markup only in HTML. Every other
 * text goes as plain text, untouched.
 */
const markedAsHtml = (text: string): string =>
  escapeText(text).replace(
    RUN_MARKERS,
    (marker) => `<span translate="no">${marker}</span>`,
  )

/** Unwraps the markers' spans in a translation and decodes its entities. */
const markedFromHtml = (html: string): string =>
  decodeHTML(
    html.replace(
      /<span\b[^>]*>\s*(⟦\d+⟧)\s*<\/span>/gi,
      (_span, marker: string) => marker,
    ),
  )

/**
 * Returns a provider that calls Cloud Translation Advanced (v3) with its
 * default model, in as few requests as the API's limits allow; a text the
 * API returns nothing for comes back as it went. A key that is not JSON
 * throws when the provider is made, without its text in the message.
 *
 * The client is made on first use: in development the config is evaluated
 * on almost every request, and a new client probes for credentials.
 *
 * @example
 * ```ts
 * translatePlugin({
 *   provider: googleCloudTranslate({
 *     credentials: process.env.GOOGLE_TRANSLATE_CREDENTIALS_JSON,
 *     projectId: 'my-project',
 *   }),
 * })
 * ```
 */
export const googleCloudTranslate = ({
  credentials: key,
  projectId,
}: GoogleCloudTranslateOptions): TranslationProvider => {
  const credentials = typeof key === 'string' ? parsedKey(key) : key
  let client: TranslationServiceClient | undefined
  const getClient = (): TranslationServiceClient => {
    // oxlint-disable-next-line typescript/no-deprecated -- the site's own key from its environment, never a request's
    client ??= new TranslationServiceClient({ credentials })
    return client
  }
  return {
    name: 'google-cloud-translation',
    async translate(texts, from, to) {
      const translated = [...texts]
      const all = texts.map((_text, index) => index)
      for (const html of [false, true]) {
        const indices = all.filter(
          (index) => hasRunMarkers(texts[index]!) === html,
        )
        for (const request of getRequests(texts, indices)) {
          const [response] = await getClient().translateText({
            parent: `projects/${projectId}/locations/${location}`,
            contents: request.map((index) =>
              html ? markedAsHtml(texts[index]!) : texts[index]!,
            ),
            mimeType: html ? 'text/html' : 'text/plain',
            sourceLanguageCode: from,
            targetLanguageCode: to,
          })
          request.forEach((index, position) => {
            const text = response.translations?.[position]?.translatedText
            if (typeof text === 'string') {
              translated[index] = html ? markedFromHtml(text) : text
            }
          })
        }
      }
      return translated
    },
  }
}
