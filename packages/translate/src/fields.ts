import type { Field } from 'payload'

import { tr } from './translations/labels'

/**
 * The sync bookkeeping the hooks stamp on every save: when the default
 * locale last changed, and when each other locale was last written: by a
 * person or by the job. The badge compares the two and flags a locale whose
 * translation predates the source.
 */
export const translationStatusFields = ({
  refresh = false,
}: {
  /** Whether an editor may ask for a locale anew: where there is a provider. */
  refresh?: boolean
} = {}): Field[] => [
  {
    name: 'sourceUpdatedAt',
    type: 'date',
    admin: {
      date: { pickerAppearance: 'dayAndTime' },
      position: 'sidebar',
      readOnly: true,
      description: tr('translate:sourceUpdatedAtDescription'),
    },
  },
  {
    name: 'localeSyncedAt',
    type: 'date',
    localized: true,
    admin: {
      date: { pickerAppearance: 'dayAndTime' },
      position: 'sidebar',
      readOnly: true,
      description: tr('translate:localeSyncedAtDescription'),
    },
  },
  {
    name: 'needsReviewNotice',
    type: 'ui',
    admin: {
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
      position: 'sidebar',
      components: {
        Field: '@pravahaone/payload-translate/client#RefreshTranslationButton',
      },
    },
  },
]
