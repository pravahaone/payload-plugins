import type { PluginLanguage } from '../types'

/**
 * The admin panel's strings for the account model, under the `profile`
 * namespace: what a staff member reads on the users collection and the
 * collections the plugin owns — labels, descriptions, the options of a
 * select. Spanish has a file of its own with every key of this one; a
 * language the app enables without one takes this one, and the app's own
 * value for a key wins.
 */
export const enTranslations = {
  profile: {
    birthdateDescription:
      'Optional; once given, the full date: year, month and day. An older record may hold only part of one, which staff can correct or clear here. Stored encrypted: it cannot be searched, sorted or filtered here, and a database backup does not expose it. An admin can still read it.',
    'contact.addressOnePrimary': 'Only one address can be marked primary',
    'contact.addressPrimary': 'Primary',
    'contact.addressPrimaryDescription': 'Used for mailings and tax letters.',
    'contact.labelTaken': 'Label must be unique',
    'contact.phoneOnePrimary': 'Only one number can be marked primary',
    'contact.phonePrimary': 'Primary',
    'contact.phonePrimaryDescription':
      'The one used when only one number can be shown.',
    'contact.phonePrimaryNeedsVerified':
      'Only a verified number can be marked primary',
    'contact.smsConsent': 'Consent to text messages',
    'contact.smsConsentAgreed': 'Agreed',
    'contact.smsConsentAgreedAt': 'Agreed on',
    'contact.smsConsentDescription':
      'Only the member can give or end this consent. It records the time and the consent text in the member’s language. If the number changes, the consent is cleared.',
    'contact.smsConsentLanguage': 'Language',
    'contact.smsConsentWords': 'Words shown',
    'contact.verificationRequestedAtDescription':
      'When a code was last requested - the request cooldown keys on this.',
    'contact.verifiedDescription':
      'Proven by a one-time code sent to this number. System-set; staff may set it by hand for a number verified out of band.',
    deathDateDescription:
      'The date the person died, if known - as reported by staff or family. Distinct from memorializedAt (when staff processed the memorialize action, above), which may be days or weeks later.',
    deletionRequestedAtDescription:
      'Set when the account holder requests self-service closure, cleared on cancel or on confirm. Staff-visible marker only - the actual capability lives in deletionTokenHash.',
    documentCategoryDescription:
      '"Tax receipt" is set automatically by the annual-letter job, or by staff when backfilling a scanned historical letter. Everything else stays "General".',
    documentCategoryGeneral: 'General',
    documentCategoryTaxReceipt: 'Tax receipt',
    documentContextDescription:
      'Optional context shown alongside the download link.',
    documentDescription:
      'Files for ONE specific member to download from their account - a tax receipt, a signed agreement. Not for anything meant to be public; use Media for that.',
    documentOwnerDescription: 'The member who can see and download this file.',
    documentTitleDescription:
      'Shown to the member as the name of the download - "2025 Donation Receipt", not the raw filename.',
    documentUploadedByDescription:
      'Set automatically from the signed-in staff member.',
    emailAddressDescription:
      'An address the profile holds, unique across every profile. Members change their addresses on their account page.',
    emailOnePrimary: 'Only one email address can be primary.',
    emailIsPrimaryDescription:
      "Mirrors this profile's sign-in email. Exactly one row is true.",
    emailIsPrivateRelay: 'Kept private with Apple',
    emailLinkedAccountIdDescription:
      "The Better Auth `account` row (its own id, not the provider's accountId) that last verified this address - which email belongs to which connected account when several share one provider. Cleared alongside `provider` on disconnect.",
    emailProviderApple: 'Apple',
    emailProviderDescription:
      'Which OAuth provider last verified this address, if any - drives the "Connected to X" badge. System-set only.',
    emailProviderGoogle: 'Google',
    emailsDescription:
      'Every verified address on this profile. Exactly one is primary and mirrors the sign-in email above. System-managed - members change these through the account page, never here.',
    emailVerifiedDescription:
      'Set by Better Auth when the address is confirmed, or by the provider on social sign-in.',
    erasedAtDescription:
      'Set by POST /api/users/:id/erase. Its presence means the personal fields on this row have been scrubbed and the row is a tombstone.',
    gender: 'Gender',
    genderDescription:
      'As this person gives it. Optional; used where a booking includes lodging.',
    group: 'People',
    imageDescription:
      'Avatar URL supplied by the social provider. Not a Payload upload.',
    imageRefused: 'An avatar must be a Google profile photo or an image file.',
    journalCreatedByDescription:
      'Who did this: the account signed in when it was recorded. Empty for a change made from a shell or a webhook, or through a link sent by email.',
    journalDescription:
      'Append-only. Entries cannot be edited or deleted by anyone. Correct a mistake with a second entry.',
    journalDetailDescription:
      'What happened and why: how the request arrived, how identity was checked, who authorized it. This is personal data, disclosable on a subject access request, and it is cleared on erasure while the entry itself is kept.',
    journalDetailErasedDescription:
      'Set when the subject was erased and this entry’s free text was scrubbed. The event and its date are kept deliberately.',
    journalEventAgeRefused: 'Birthdate refused as under the minimum age',
    journalEventAgeRestricted: 'Flagged as under the age threshold',
    journalEventAgeRestrictionLifted: 'Age restriction lifted',
    journalEventClosed: 'Account closed',
    journalEventClosureRequested: 'Closure requested',
    journalEventDescription:
      'A fixed vocabulary rather than free text, so the trail is filterable and one event means one thing across a whole app. Staff can add only “Other”; the system writes every other event.',
    journalEventEmailAdded: 'Email address added',
    journalEventEmailChanged: 'Email address changed',
    journalEventErased: 'Erased',
    journalEventErasureRequested: 'Erasure requested (Art. 17)',
    journalEventErasureWarned: 'Warned of erasure',
    journalEventTwoFactorReset: 'Two-step verification reset',
    twoFactorResetAtDescription:
      'When a reset of a lost authenticator app was started. It is removed 7 days later unless the member signs in with it or cancels. Clear it to cancel the reset.',
    journalEventMemorialized: 'Memorialized',
    journalEventOther: 'Other',
    journalEventPhoneChanged: 'Primary phone number changed',
    journalEventPhoneVerified: 'Phone number verified',
    journalEventRecordsReassigned: 'Records reassigned to another profile',
    journalEventRelationshipChanged: 'Relationship added or removed',
    journalEventRestored: 'Account restored',
    journalEventRolesChanged: 'Roles changed',
    journalEventSarAnswered: 'Subject access request answered',
    journalEventSmsConsentEnded: 'Consent to text messages ended',
    journalEventSmsConsentGiven: 'Consent to text messages given',
    journalEventTermsAccepted: 'Terms accepted',
    journalEventTiersChanged: 'Tiers changed',
    journalUserDescription: 'The account this entry is about.',
    localeResetFromDescription:
      "Set automatically when a sign-in finds this account's preferred language no longer supported - records what it was reset FROM, for the one-time notice on the account page. Cleared when that notice is dismissed.",
    memorializedAtDescription:
      'Set via POST /api/users/:id/memorialize. Blocks sign-in and stops mailings while keeping the account and its history intact. Record who now handles affairs as a "Handles affairs for" relationship on THEIR account, never shared credentials.',
    mergeDescription:
      'The record of one attempt to merge two accounts: the account that is kept, the account that is absorbed, and the status of the attempt.',
    mergeLoserConfirmedAtDescription: 'When the loser-side link was clicked.',
    mergeLoserDescription:
      'The account that is absorbed and then hard-deleted. Nulled automatically once that delete happens.',
    mergeLoserEmailSnapshotDescription:
      "The loser's primary address at request time.",
    mergeMemberStartedDescription:
      'Started by the member from their account, which stays. It runs once the member confirms the merge from both accounts, without a staff step.',
    mergeNoteDescription:
      'Optional staff context captured at request time (how the duplicate was noticed, etc). Free text - disclosable on a subject access request.',
    mergeRequestedByDescription:
      'The staff member who initiated this merge request.',
    mergeStatusCancelled: 'Canceled',
    mergeStatusCompleted: 'Completed',
    mergeStatusConfirmed: 'Confirmed, ready to execute',
    mergeStatusExpired: 'Expired',
    mergeStatusPending: 'Pending confirmation',
    mergeSurvivorConfirmedAtDescription:
      'When the survivor-side link was clicked.',
    mergeSurvivorDescription: 'The account that remains after the merge.',
    mergeSurvivorEmailSnapshotDescription:
      "The survivor's primary address at request time. Kept even after `survivor` is populated, so the record stays readable if that account is later itself deleted or changes address.",
    minorRestrictedAtDescription:
      'Set automatically when a birthdate puts this person under the app’s age threshold: marketing consent is withdrawn and the account is flagged. It does NOT block sign-in. It is cleared once a day after they reach the age threshold, with a journal entry.',
    nameDescription:
      'The name shown for this person. It is built from the name parts until the person sets their own on their account page. Better Auth requires this field and writes it directly on social sign-up, which is why it is stored rather than virtual.',
    noteAuthorDescription: 'Set automatically from the signed-in staff member.',
    noteBodyDescription:
      'Write this as though the person will read it: by default they can, and even when hidden it is disclosable on a subject access request. Factual and specific; no character judgments.',
    noteDescription:
      'Staff observations. Visible to the person by default. Write them as though they will read them, because they can.',
    noteUserDescription: 'The person this note is about.',
    noteVisibleToSubjectDescription:
      'On by default, deliberately. Untick ONLY for a record that must be kept and must not be shown, safeguarding being the clear case. Hiding it does not exempt it from a subject access request.',
    pendingLinkAddressDescription: 'The address awaiting verification.',
    pendingLinkOwnerDescription: 'The profile that asked to add this address.',
    pendingLinkTokenDescription:
      'Single use - the row is deleted on redemption.',
    phoneNumberDescription:
      'Derived: the verified primary number from the phone list below. Where SMS codes go.',
    phoneNumberVerifiedDescription: 'Derived alongside phoneNumber.',
    'pronounOptions.he-him': 'he/him',
    'pronounOptions.she-her': 'she/her',
    'pronounOptions.they-them': 'they/them',
    pronouns: 'Pronouns',
    pronounsDescription: 'As this person describes themselves.',
    relationship: 'Relationship',
    relationshipInvitation: 'Relationship invitation',
    relationshipInvitations: 'Relationship invitations',
    relationshipInvitationsDescription:
      'Invitations this person sent to record a relationship, waiting to be accepted. The address is the one the invitation was sent to; it is deleted when the invitation is accepted, declined or expires.',
    relationshipNoteDescription:
      'Optional context. Personal data about both people, disclosable to either on a subject access request: keep it factual.',
    relationships: 'Relationships',
    relationshipsDescription:
      'Each person sees their own rows of spouse, parent, child, sibling and other family, and may end one; never the note, and never the other types. Grants NOTHING: no shared view, no sign-in, and above all no role inheritance.',
    relationshipTypeAffairsHandledBy: 'Affairs handled by',
    relationshipTypeChildren: 'Child',
    relationshipTypeColleague: 'Colleague',
    relationshipTypeHandlesAffairs: 'Handles affairs for',
    relationshipTypeKnows: 'Friend / acquaintance',
    relationshipTypeParent: 'Parent',
    relationshipTypeRelatedTo: 'Other family',
    relationshipTypeSibling: 'Sibling',
    relationshipTypeSpouse: 'Spouse or partner',
    tiers: 'Tiers',
    tiersDescription:
      "The person's standing with the organization, shown to them on their account page and to staff, never to the public. A tier brings the tiers above it; to take one of those away, remove the tier below it first.",
    termsAcceptedAtDescription: 'When they accepted it. Set automatically.',
    termsAcceptedLocaleDescription:
      'The language of the page the terms were accepted on. Set automatically.',
    termsAcceptedMinimumAgeDescription:
      'The minimum age the person stated they are with the acceptance. Set automatically.',
    termsAcceptedVersionDescription:
      'Version of the Terms document this user accepted. Set at signup - not edited by hand.',
    termsAcceptedVersionIdDescription:
      'The id of the published version of the Terms text that was accepted. Set automatically.',
    twoFactorOtpChannelDescription:
      'Where one-time codes for the second factor are sent. SMS is weaker than an authenticator app (SIM swap); offered so a member with no authenticator still has a second factor.',
    twoFactorOtpChannelSms: 'Text message (SMS) to the primary phone',
    /** The fields the plugin adds to the users collection in every app. */
    'users.deviceTimezoneDescription':
      'The time zone their device last reported, which mails use while their own is unset (auto-detect). Written by the site, not by hand.',
    'users.joinUnfinished': 'Joining not finished',
    'users.preferences': 'Preferences',
    'users.publicIdDescription':
      'System-derived external reference. Not guaranteed unique. Never editable.',
    'users.timezoneDescription':
      'IANA timezone identifier, e.g. "Asia/Tokyo". Unset means auto-detect from the browser. Used for date and time display.',
    /**
     * What a privacy or cookie policy may state or cover from the plugin's
     * settings.
     */
    /** The account's admin panel controls, worded by the client components. */
    'panel.merge.cancel': 'Cancel this request',
    'panel.merge.cancelled':
      'Canceled. Reload this page to see the new status.',
    'panel.merge.cancelling': 'Canceling…',
    'panel.merge.couldNotCancel': 'Could not cancel this request. Try again.',
    'panel.merge.couldNotStart': 'Could not start the merge.',
    'panel.merge.discarded': 'Discarded: {{items}}.',
    'panel.merge.emailsSent':
      'Confirmation emails sent to both addresses. Nothing is merged until the member confirms the merge from both accounts. See the new row in User Merge Requests.',
    'panel.merge.emailsFailed':
      'Merge request created, but the confirmation email failed to send to: {{sides}}. Check the mail logs before waiting on a click.',
    'panel.merge.execute': 'Execute merge',
    'panel.merge.executeDescription':
      'The member confirmed the merge from both accounts by email. This is irreversible: the loser account is hard-deleted once it runs. Type each account’s CURRENT email address (not necessarily what it was when this request was created) to confirm you mean these two accounts, right now.',
    'panel.merge.executeHeading': 'Execute this merge',
    'panel.merge.failed': 'The merge failed. Try again.',
    'panel.merge.inProgress':
      'One of these accounts already has a merge request in progress.',
    'panel.merge.loserEmailPlaceholder': 'Loser’s current email',
    'panel.merge.loserLabel': 'The duplicate account’s email',
    'panel.merge.loserPlaceholder': 'duplicate-account@example.com',
    'panel.merge.merged': 'Merged. The loser account is gone.',
    'panel.merge.merging': 'Merging…',
    'panel.merge.noteLabel': 'Note (optional)',
    'panel.merge.notePlaceholder':
      'Optional note: how the duplicate was noticed, etc.',
    'panel.merge.reload': 'Reload this page. The request is now completed.',
    'panel.merge.repointed': 'Repointed: {{items}}.',
    'panel.merge.start': 'Start merge',
    'panel.merge.startDescription':
      'This account stays. Enter the OTHER (duplicate) account’s email. Nothing is merged until the member confirms the merge from both accounts by email and a staff member executes it afterward.',
    'panel.merge.startHeading': 'Merge a duplicate account into this one',
    'panel.merge.starting': 'Starting…',
    'panel.merge.survivorEmailPlaceholder': 'Survivor’s current email',
    'panel.verification.alreadyVerified':
      'This address was verified just now. Nothing sent.',
    'panel.verification.couldNotSend': 'Could not send it. Try again.',
    'panel.verification.resend': 'Resend verification email',
    'panel.verification.sending': 'Sending…',
    'panel.verification.sent': 'Sent',
    'panel.verification.sentNote': 'Sent. It can take a few minutes to arrive.',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}
