import type { PluginLanguage } from '../types'

/**
 * The plugin's admin panel strings in English, under the `subscription`
 * namespace: the labels, descriptions and select options of its collections
 * and of the groups it adds to a tag and to a listed collection. A language
 * the app enables without a file of its own takes these, and the app's own
 * value for a key wins.
 */
export const enTranslations = {
  subscription: {
    group: 'Newsletter',
    'issues.collectionDescription':
      'What was sent, to whom, and when. Created when a document first publishes, when staff send it again, by a digest, or by a reminder; never by hand.',
    'issues.contentDescription':
      'The message per language, as sent. Taken when the job starts; edits to the source afterwards change nothing here.',
    'issues.createdByDescription': 'Who published or sent it.',
    'issues.exceptDescription':
      'The accounts and email addresses this send leaves out.',
    'issues.failedCountDescription':
      'Recipients the provider refused outright.',
    'issues.itemsDescription': 'The documents a digest collected.',
    'issues.kindDigest': 'Digest',
    'issues.kindPublish': 'First publish',
    'issues.kindReminder': 'Reminder',
    'issues.kindResend': 'Sent again',
    'issues.lastErrorDescription':
      'Why the last attempt stopped. Kept after a successful resume.',
    'issues.lastRecipientIdDescription':
      'The id of the last recipient attempted. Clearing it restarts the issue from the beginning and mails everyone again.',
    'issues.noPostalAddress':
      'No postal address is set for the organization, so this mail carries none. Anti-spam laws ask every mailing to show one.',
    'issues.reasonDescription':
      'Why this was sent again, as the staff member gave it.',
    'issues.recipientCountDescription':
      'Counted when the send started: those subscribed when the issue was made, less any it may not mail.',
    'issues.sendAtDescription':
      'When the job may start. Until then the issue can be cancelled from the document.',
    'issues.sentAtDescription': 'When the send completed.',
    'issues.sentCountDescription': 'Recipients attempted so far.',
    'issues.sourceDescription': 'The document this issue is a copy of.',
    'issues.statusDescription':
      'Set by the send job. An issue stuck on `sending` means the job died; the next run resumes from the cursor.',
    'issues.statusFailed': 'Failed',
    'issues.statusScheduled': 'Scheduled',
    'issues.statusSending': 'Sending',
    'issues.statusSent': 'Sent',
    'issues.tagsDescription':
      'Whose subscribers received it: people with a confirmed subscription to any of these, minus anyone suppressed.',
    'issues.titleDescription':
      'The subject in the site’s default language, when the issue was created.',
    /** The newsletter panel's strings on a listed document. */
    'status.cancelled': 'Cancelled. Nothing will be sent.',
    'status.counting': 'Sending: counting who it goes to…',
    'status.couldNotCancel': 'Could not cancel.',
    'status.couldNotLookUp': 'Could not look up the recipients.',
    'status.couldNotResume': 'Could not resume.',
    'status.couldNotSendAgain': 'Could not send it again.',
    'status.failedAfter': 'Failed after {{sent}} of {{recipients}}',
    'status.heading': 'Newsletter',
    'status.keepAsIs': 'Keep as is',
    'status.loading': 'Loading…',
    'status.mailsAt': 'Mails at {{when}}{{again}}.',
    'status.mailsNever': 'Publishing it mails nobody.',
    'status.mailsOnce':
      'Mails once, to the subscribers of its tags, when it first publishes.',
    'status.nobodySubscribed': 'Nobody is subscribed to its tags right now.',
    'status.nothingSent': 'Nothing sent.',
    'status.reasonPlaceholder': 'Why it is being sent again (recorded)',
    'status.resume': 'Resume',
    'status.resumed': 'Resumed. It carries on to those it had not reached.',
    'status.scheduled':
      'Scheduled. It mails at {{when}} unless cancelled before then.',
    'status.sendAgain': 'Send again',
    'status.sendAgainAsk': 'Send again…',
    'status.sendAgainTo':
      'Send again to {{count}} subscribers? It mails after the cancel window.',
    'status.sendAgainToUpTo':
      'Send again to up to {{count}} subscribers? It mails after the cancel window.',
    'status.sendAgainToOne':
      'Send again to 1 subscriber? It mails after the cancel window.',
    'status.sending': 'Sending: {{sent}} of {{recipients}}',
    'status.sent': 'Sent {{when}} to {{sent}} of {{recipients}}',
    'status.sentAgain': ' (sent again)',
    'status.sentAgainReason': ', sent again: {{reason}}',
    'status.closePreview': 'Close the preview',
    'status.couldNotTest': 'Could not make the test mail.',
    'status.previewMail': 'Preview the mail',
    'status.sendTest': 'Send a test to me',
    'status.testSent': 'Test sent to your email address.',
    'sources.firstPublishedAtDescription':
      'When this first published. The send happens once, then.',
    'sources.sendOnPublish': 'Mail subscribers on first publish',
    'sources.sendOnPublishDescription':
      'Sent once, to the subscribers of this document’s tags, when it first publishes. Later edits change the page and nothing in any inbox.',
    'sources.visibilityBoth': 'On the site and by email',
    'sources.visibilityDescription':
      'By email only makes this an announcement: it mails on publish and has no page on the site.',
    'sources.visibilityEmail': 'By email only',
    'sources.visibilityWeb': 'On the site only',
    'suppressions.collectionDescription':
      'Do-not-mail list. Survives account deletion by design. Deleting a row here re-enables sending.',
    'suppressions.emailDescription':
      'Lowercased by the writing code, so one address cannot be suppressed twice through capitalization and a lookup cannot miss a suppression that exists.',
    'suppressions.noteDescription':
      'Optional context for staff. Keep it factual: this is personal data and disclosable on a subject access request.',
    'suppressions.reasonBounced': 'Hard bounce',
    'suppressions.reasonComplained': 'Spam complaint',
    'suppressions.reasonDescription':
      'Drives behavior: only `unsubscribed` may be overridden by the person opting in again. The rest block sending outright.',
    'suppressions.reasonErased': 'Erased on request',
    'suppressions.reasonManual': 'Added by staff',
    'suppressions.reasonUnsubscribed': 'Unsubscribed',
    'tags.description':
      'Shown beside the checkbox on the signup form. Say what someone is agreeing to receive, and roughly how often. Not machine-translated: this is what a person consents to.',
    'tags.frequencyDaily': 'Daily digest',
    'tags.frequencyDescription':
      'A digest collects what published under the tag since the last issue into one message.',
    'tags.frequencyImmediate': 'Immediately, as each document publishes',
    'tags.frequencyWeekly': 'Weekly digest',
    'tags.groupDescription':
      'People subscribe to tags. A document under a subscribable tag mails its subscribers when it first publishes.',
    'tags.subscribableDescription':
      'Offered on the signup form and the preference center. Untick to retire the mailing: existing consent records stay intact and nothing more is sent.',
    'subscribers.accountDescription':
      'The account whose member keeps this row from the account page. Optional: most subscribers have none. A memorialized or restricted account at the row or its address stops its mail.',
    'subscribers.collectionDescription':
      'Who is mailed, one row per address. Subscribing creates a row here, never an account; a row is linked to an account once its member manages their mailings from the account page.',
    'subscribers.emailDescription':
      'Where the mailings go. Stored lowercased, so one address is one row.',
    'subscribers.localeDescription':
      'The language of the page where the person asked for this subscription.',
    'subscribers.noticeVersionDescription':
      'The version of the privacy policy the person was shown when they asked for this subscription. Empty where none was published.',
    'subscribers.preferredLocaleDescription':
      'The language the mailings come in: the one the person subscribed or confirmed in. Where it is empty, the linked account’s.',
    'subscribers.sourceDescription':
      'Where the request came from: footer form, account page, staff import. Part of the consent record.',
    'subscribers.statusDescription':
      'Only `subscribed` may be mailed. `pending` has not confirmed and receives nothing but the confirmation request.',
    'subscribers.statusPending': 'Pending confirmation',
    'subscribers.statusSubscribed': 'Subscribed',
    'subscribers.statusUnsubscribed': 'Unsubscribed',
    'subscribers.subscription': 'Subscription',
    'subscribers.subscriptions': 'Subscriptions',
    'subscribers.subscriptionsDescription':
      'Mailing lists this person has asked for. Consent is per tag and carries its own timestamps.',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}
