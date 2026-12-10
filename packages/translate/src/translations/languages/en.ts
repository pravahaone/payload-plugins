import type { PluginLanguage } from '../types'

/**
 * The plugin's admin panel strings in English, under the `translate`
 * namespace: the descriptions of the two sync stamps, the stale badge and
 * the "Re-translate" button. A language the app enables without a file of
 * its own takes these, and the app's own value for a key wins.
 */
export const enTranslations = {
  translate: {
    sourceUpdatedAtDescription:
      'When this document was last saved in the default locale. Set automatically - not editable.',
    localeSyncedAtDescription:
      'When THIS locale was last saved - by a human edit or the auto-translate job. Compared against sourceUpdatedAt to flag a possibly-stale translation. Set automatically - not editable.',
    refresh: 'Re-translate from {{source}}',
    refreshCancel: 'Cancel',
    refreshConfirm: 'Re-translate',
    refreshFailed:
      'The translation could not be asked for. Try again, or ask whoever runs the site.',
    refreshLive:
      'This document has no drafts: the new {{locale}} translation replaces the current one as soon as it is written. Re-translate?',
    refreshQueuedDraft:
      'Asked for. A draft of the {{locale}} translation arrives within a few minutes: compare it with the published one under Versions, then publish it.',
    refreshQueuedLive:
      'Asked for. The {{locale}} translation is replaced within a few minutes.',
    needsReview:
      '⚠ Needs review: the {{source}} content changed since this locale was last translated or edited.',
  },
}

/** English as one of Payload's languages, for the map in `../index.ts`. */
export const en: PluginLanguage = {
  dateFNSKey: 'en-US',
  translations: enTranslations,
}
