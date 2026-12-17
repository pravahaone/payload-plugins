import type { BasePayload } from 'payload'

import { getMemberPolicy } from '../account/get-member-policy'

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
const getPageLocale = (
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

/**
 * Returns the page's language a sign-up request names, where it is one a
 * member may choose: the users collection's `preferredLocale` offers it.
 */
export const getSignUpLocale = (
  payload: BasePayload,
  headers: Headers | null | undefined,
): null | string => {
  const locale = getPageLocale(payload, headers)
  const field = payload.collections?.users?.config.flattenedFields.find(
    ({ name }) => name === 'preferredLocale',
  )
  const options = field && 'options' in field ? field.options : []
  return options.some((option) =>
    typeof option === 'string' ? option === locale : option.value === locale,
  )
    ? locale
    : null
}

/** Returns what an acceptance records, all of it the server's. */
export const buildTermsAcceptance = (
  payload: BasePayload,
  terms: PublishedTerms,
  headers: Headers | null | undefined,
): Record<string, unknown> => ({
  termsAcceptedAt: new Date().toISOString(),
  termsAcceptedLocale: getPageLocale(payload, headers),
  termsAcceptedMinimumAge: getMemberPolicy(payload).minimumAge,
  termsAcceptedVersion: terms.version,
  termsAcceptedVersionId: String(terms.versionId),
})

/**
 * Returns the terms acceptance for Better Auth's user `create.before` hook,
 * on the email sign-up form, whose checkbox is the acceptance. Fails open:
 * with no published version, or a lookup that throws, the sign-up goes on
 * without it, the gap is logged, and the acceptance is asked for later.
 */
export const setTermsAcceptance = async (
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

    return { data: buildTermsAcceptance(payload, terms, headers) }
  } catch (error) {
    payload.logger.error({
      err: error,
      msg: 'Could not stamp terms acceptance; this signup is UNSTAMPED.',
    })

    return undefined
  }
}
