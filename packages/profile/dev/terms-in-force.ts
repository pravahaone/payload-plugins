import type { PublishedTerms } from '../src/auth/build-terms-acceptance'

/** The terms in force in the dev app: none, until a test names some. */
export const termsInForce: { current: null | PublishedTerms } = {
  current: null,
}
