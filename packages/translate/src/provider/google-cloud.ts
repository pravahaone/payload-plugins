import { TranslationServiceClient } from '@google-cloud/translate'
import { decodeHTML } from 'entities'
import { escapeText } from 'entities/escape'

import { hasRunMarkers, RUN_MARKERS } from '../markers'
import type { TranslationProvider } from './types'

/** What the Google adapter is given: the project the v3 API is called against, and how it authenticates. */
export type GoogleCloudTranslateOptions = {
  /**
   * A service-account key, as the JSON object or its text, which a site
   * keeps as one line in its environment so the same value works locally,
   * on Vercel and in a container. None falls back to Application Default
   * Credentials, which is what a site on Google's own hosting has.
   */
  credentials?: Record<string, unknown> | string
  /** The Google Cloud project; Cloud Translation v3 needs one. */
  projectId: string
}

/** The key's text as an object; blank is none. */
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

// Only regional and glossary features need a location; plain text uses the global endpoint.
const location = 'global'

/** `translateText`'s own limits: at most 1024 texts a request, and under 30,000 code points in all. */
const MOST_TEXTS = 1024
const MOST_CODE_POINTS = 30_000

/** The texts' indices, in order, split into requests within the limits; a text longer than the limit goes in a request of its own. */
const requestsOf = (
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
 * Cloud Translation keeps markup only in HTML: a text with run markers goes
 * as HTML, each marker in `<span translate="no">`, which the API documents
 * as the way to leave something untranslated, and comes back with the
 * spans unwrapped and the entities decoded. Every other text goes as plain
 * text, untouched.
 */
const markedAsHtml = (text: string): string =>
  escapeText(text).replace(
    RUN_MARKERS,
    (marker) => `<span translate="no">${marker}</span>`,
  )

const markedFromHtml = (html: string): string =>
  decodeHTML(
    html.replace(
      /<span\b[^>]*>\s*(⟦\d+⟧)\s*<\/span>/gi,
      (_span, marker: string) => marker,
    ),
  )

/**
 * Cloud Translation Advanced (v3), through its default NMT model. An
 * adapter object in the shape of the first-party ones: its keys are what
 * the site hands it, and it reads nothing itself.
 *
 * The client is constructed on first use, not when the adapter is made:
 * the config that builds it is re-evaluated on essentially every request
 * in development, and an eager client runs google-auth's credential
 * detection (including a metadata-server probe that fails off-GCP with a
 * warning) on every page view.
 *
 * A batch goes in as few requests as the API's limits allow, one per MIME
 * type; a text the API returns nothing for comes back as it went. A key
 * that is not JSON is refused here, at boot, rather than inside a job
 * hours later, and without its text in the message.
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
        for (const request of requestsOf(texts, indices)) {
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
