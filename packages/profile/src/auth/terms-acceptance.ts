import type { BasePayload } from 'payload'

/**
 * Where the current terms version comes from, supplied by the site so
 * the package names no content collection.
 */
export type TermsVersionSource = (
  payload: BasePayload,
) => Promise<string | null>

/**
 * Better Auth's user `create.before` hook body, for the email sign-up form,
 * whose tick is the acceptance: the terms version and the time, both the
 * server's and never the client's.
 * Fails open: with no published version, or a lookup that throws, the signup
 * goes on unstamped, the gap is logged, and the re-consent prompt collects it.
 */
export const stampTermsAcceptance = async (
  payload: BasePayload,
  currentTermsVersion: TermsVersionSource,
): Promise<{ data: Record<string, unknown> } | undefined> => {
  try {
    const version = await currentTermsVersion(payload)

    if (!version) {
      payload.logger.warn(
        'No published Terms document with a version was found, so this ' +
          'signup is UNSTAMPED. Check that a legal-documents entry with ' +
          "type 'terms' exists, is PUBLISHED, and has a non-empty `version`.",
      )

      return undefined
    }

    return {
      data: {
        termsAcceptedVersion: version,
        termsAcceptedAt: new Date().toISOString(),
      },
    }
  } catch (error) {
    payload.logger.error({
      err: error,
      msg: 'Could not stamp terms acceptance; this signup is UNSTAMPED.',
    })

    return undefined
  }
}
