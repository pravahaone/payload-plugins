import type { BasePayload } from 'payload'

import { memberPolicy } from '../account/member-policy'

/**
 * The terms in force: their version label, where they have one, and the id
 * of the published text's version.
 */
export type PublishedTerms = {
  version: null | string
  versionId: number | string
}

/** Where the terms in force come from: a function the app passes. */
export type TermsVersionSource = (
  payload: BasePayload,
) => Promise<null | PublishedTerms>

/**
 * Returns the page's language a request names (`Content-Language`, else
 * `Accept-Language`), where it is one of the app's locales.
 */
export const pageLocale = (
  payload: BasePayload,
  headers: Headers | null | undefined,
): null | string => {
  const codes = payload.config.localization
    ? payload.config.localization.localeCodes
    : []
  for (const name of ['content-language', 'accept-language']) {
    const code = headers?.get(name)?.split(',')[0]?.split(';')[0]?.trim()
    if (!code) continue
    if (codes.includes(code)) return code
    const base = code.split('-')[0]!
    if (codes.includes(base)) return base
  }
  return null
}

/** Returns what an acceptance records, all of it the server's. */
export const termsAcceptance = (
  payload: BasePayload,
  terms: PublishedTerms,
  headers: Headers | null | undefined,
): Record<string, unknown> => ({
  termsAcceptedAt: new Date().toISOString(),
  termsAcceptedLocale: pageLocale(payload, headers),
  termsAcceptedMinimumAge: memberPolicy(payload).minimumAge,
  termsAcceptedVersion: terms.version,
  termsAcceptedVersionId: String(terms.versionId),
})

/**
 * Better Auth's user `create.before` hook body, for the email sign-up form,
 * whose tick is the acceptance (`termsAcceptance`).
 * Fails open: with no published version, or a lookup that throws, the signup
 * goes on unstamped, the gap is logged, and the re-consent prompt collects it.
 */
export const stampTermsAcceptance = async (
  payload: BasePayload,
  currentTermsVersion: TermsVersionSource,
  headers?: Headers | null,
): Promise<{ data: Record<string, unknown> } | undefined> => {
  try {
    const terms = await currentTermsVersion(payload)

    if (!terms) {
      payload.logger.warn(
        'No published Terms document was found, so this signup is ' +
          'UNSTAMPED. Check that a legal-documents entry with ' +
          "type 'terms' exists and is PUBLISHED.",
      )

      return undefined
    }

    return { data: termsAcceptance(payload, terms, headers) }
  } catch (error) {
    payload.logger.error({
      err: error,
      msg: 'Could not stamp terms acceptance; this signup is UNSTAMPED.',
    })

    return undefined
  }
}
