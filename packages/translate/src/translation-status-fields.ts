import type { Field } from 'payload'

import { createTranslatedLabel } from './translations/labels'

/**
 * Returns the fields the plugin adds to a document: `sourceLocale`, the
 * locale the document was first written in; `sourceUpdatedAt`, when a
 * translated text last changed in that locale; `localeUpdatedAt`, when each
 * other locale was last written, by a person or by the job; and the badge
 * that compares the two dates and the "Re-translate" button. Where the
 * plugin is disabled, the two `ui` fields stay and the admin panel hides them.
 */
export const translationStatusFields = ({
  disabled = false,
  refresh = false,
}: {
  /** Whether the plugin is disabled. */
  disabled?: boolean
  /** Whether to offer the "Re-translate" button: where there is a provider. */
  refresh?: boolean
} = {}): Field[] => [
  {
    // Text, not a select: a select is a Postgres enum, which an app would
    // have to migrate for every locale it adds.
    name: 'sourceLocale',
    type: 'text',
    admin: { position: 'sidebar', readOnly: true },
  },
  {
    name: 'sourceUpdatedAt',
    type: 'date',
    admin: {
      date: { pickerAppearance: 'dayAndTime' },
      position: 'sidebar',
      readOnly: true,
      description: createTranslatedLabel(
        'translate:sourceUpdatedAtDescription',
      ),
    },
  },
  {
    name: 'localeUpdatedAt',
    type: 'date',
    localized: true,
    admin: {
      date: { pickerAppearance: 'dayAndTime' },
      position: 'sidebar',
      readOnly: true,
      description: createTranslatedLabel(
        'translate:localeUpdatedAtDescription',
      ),
    },
  },
  {
    name: 'needsReviewNotice',
    type: 'ui',
    admin: {
      ...(disabled ? { disabled: true } : {}),
      position: 'sidebar',
      components: {
        Field: '@pravahaone/payload-translate/client#NeedsReviewBadge',
      },
    },
  },
  {
    // Always in the schema, so the admin's import map always has it; shown
    // only where there is a provider to ask.
    name: 'refreshTranslation',
    type: 'ui',
    admin: {
      custom: { available: refresh },
      ...(disabled ? { disabled: true } : {}),
      position: 'sidebar',
      components: {
        Field: '@pravahaone/payload-translate/client#RefreshTranslationButton',
      },
    },
  },
]
