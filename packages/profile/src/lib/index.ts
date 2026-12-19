/**
 * Helpers and constants safe in client components, with no Payload, Node or
 * Better Auth server dependency. The `./account` and `./auth` entries are
 * server-only.
 *
 * @packageDocumentation
 */
export {
  countOutstandingNudges,
  shouldShowReminder,
  needsTermsAcceptance,
  NUDGE_SNOOZE_MS,
  buildNudgeRemindersKey,
  parseNudgeReminders,
  type NudgeReminders,
} from './account-nudges'
export {
  getAuthViewPaths,
  LINK_SIGN_UP_PATH,
  buildSignInPath,
  buildSignUpPath,
} from './get-auth-view-paths'
export {
  getLibraryStrings,
  hasLibraryPack,
  LIBRARY_LOCALE_PACKS,
  matchLibraryPack,
} from './library-strings'
export { formatAuthErrorMessage, type AuthClientError } from './auth-errors'
export { buildFinishJoiningPath } from './build-finish-joining-path'
export { getAvatarFallback } from './avatar-fallback'
export { getAvatarImageSrc } from './avatar-src'
export {
  EARLIEST_BIRTH_YEAR,
  formatBirthdate,
  parseBirthdate,
  validateBirthdateParts,
} from './birthdate'
export type { EnrollmentEligibility } from './enrollment-eligibility'
export { PROFILE_FIELD_REFUSALS } from './field-refusals'
export { buildGravatarUrl } from './gravatar'
export { needsSecondStepCode } from './needs-second-step-code'
export { MIN_PASSWORD_LENGTH } from './password-rules'
export {
  getEarnedProfileBadges,
  PROFILE_BADGES,
  type ProfileBadge,
  type ProfileBadgeContext,
} from './profile-badges'
export {
  buildOptionalSteps,
  getProfileEnrichmentChecklist,
  PROFILE_ENRICHMENT_ITEMS,
  type OptionalStep,
  type OptionalSteps,
  type OptionalStepsAnswer,
  type ProfileEnrichmentContext,
  type ProfileEnrichmentItem,
} from './profile-enrichment'
export {
  MEMBER_RELATIONSHIP_TYPES,
  type MemberRelationshipType,
  type RelatedPerson,
} from './relationship-types'
export {
  MAX_ADDRESSES,
  MAX_PENDING_INVITATIONS,
  MAX_PHONE_NUMBERS,
} from './row-limits'
export {
  getMostSpecificTiers,
  getTierLabel,
  type Tier,
  type TierLabel,
} from './tiers'
export { AUTO_TIMEZONE, formatTimezoneOffset, timezones } from './timezones'
export { parseTypedDate } from './typed-date'
export { getWaysIn, isMailboxRefusedTo } from './ways-in'
export type { SignInFacts, WayIn } from './ways-in'
