/**
 * The requests the account screens make, as plain functions with no React,
 * for an app to build its own account pages on. The React hooks of
 * `./client/react` are built on them, with the Better Auth calls, since its
 * client is React's.
 *
 * @packageDocumentation
 */
export { acceptTerms, dataExportUrl, saveAccount } from './account'
export {
  cancelAccountDeletion,
  confirmAccountDeletion,
  deletionImpact,
  requestAccountDeletion,
  type DeletionImpactRow,
  type StepUp,
} from './deletion'
export { documentsOf } from './documents'
export {
  cancelAddEmail,
  confirmAddEmail,
  pendingEmailsOf,
  previewAddEmail,
  promoteEmail,
  removeEmail,
  requestAddEmail,
  revertEmail,
} from './emails'
export { confirmMerge } from './merge'
export { promotePhone, requestPhoneVerification, verifyPhone } from './phones'
export { SignInAgain } from './sign-in-again'
