/**
 * React hooks with no markup, for an app to build its own account pages on:
 * the signed-in member and the reads a section keeps on screen, as queries in
 * the app's TanStack Query client over the requests in `./api`, and Better
 * Auth's session, sign-out and account changes through its React client.
 *
 * @packageDocumentation
 */
export {
  useAddEmailPreview,
  useDeletionImpact,
  useDocuments,
  useEmailChange,
  useEmailLink,
  useEmails,
  useSignInMethods,
  type EmailChange,
} from './queries'
export { setNames } from './set-names'
export { useSignInAgain } from './sign-in-again'
export { useCurrentUser } from './fetch-current-user'
export { useEnrollmentEligibility } from './enrollment-eligibility'
export { useOptionalSteps } from './optional-steps'
export { signOut, useSession } from '../../auth/client'
