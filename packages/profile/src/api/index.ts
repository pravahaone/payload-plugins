/**
 * The requests the account screens make, as plain functions with no React,
 * for an app to build its own account pages on. The React hooks of
 * `./client/react` are built on them, with the Better Auth calls, since its
 * client is React's.
 *
 * @packageDocumentation
 */
export { acceptTerms, getDataExportUrl, saveAccount } from './account'
export {
  cancelAccountDeletion,
  confirmAccountDeletion,
  fetchDeletionImpact,
  requestAccountDeletion,
  type DeletionImpactRow,
  type StepUp,
} from './deletion'
export { fetchUserDocuments } from './documents'
export {
  cancelAddEmail,
  confirmAddEmail,
  fetchPendingEmails,
  fetchAddEmailPreview,
  promoteEmail,
  removeEmail,
  requestAddEmail,
  revertEmail,
} from './emails'
export { discardJoining, finishJoining } from './joining'
export { confirmMerge, requestOwnMerge, requestWhichAddress } from './merge'
export { fetchOptionalSteps } from './optional-steps'
export {
  answerInvitation,
  cancelInvitation,
  endRelationship,
  inviteRelative,
  fetchInvitationPreview,
  fetchRelatedPeople,
  type InvitationPreview,
} from './related'
export { promotePhone, requestPhoneVerification, verifyPhone } from './phones'
export { RecentSignInRequired } from './recent-sign-in-required'
