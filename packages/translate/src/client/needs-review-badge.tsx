'use client'

import {
  useConfig,
  useFormFields,
  useLocale,
  useTranslation,
} from '@payloadcms/ui'

import type {
  TranslateTranslationKeys,
  TranslateTranslations,
} from '../translations'

/**
 * Sidebar notice that a translation may be stale: shown when the selected
 * locale's `localeSyncedAt` predates the default locale's `sourceUpdatedAt`.
 * A comparison of two sibling form fields; writes nothing.
 */
export function NeedsReviewBadge() {
  const { t } = useTranslation<
    TranslateTranslations,
    TranslateTranslationKeys
  >()
  const locale = useLocale()
  const { config } = useConfig()
  const localization = config.localization || undefined
  const defaultLocale = localization?.defaultLocale
  const sourceLabel = (() => {
    const entry = localization?.locales.find(
      (candidate) => candidate.code === defaultLocale,
    )
    const label = entry?.label
    return typeof label === 'string'
      ? label
      : (defaultLocale ?? 'default-locale')
  })()
  const [sourceUpdatedAt, localeSyncedAt] = useFormFields(([fields]) => [
    fields?.sourceUpdatedAt?.value as string | undefined,
    fields?.localeSyncedAt?.value as string | undefined,
  ])

  // Nothing to review in the source locale, and nothing to compare before
  // the first default-locale save.
  if (!locale || locale.code === defaultLocale || !sourceUpdatedAt) {
    return null
  }

  const isStale =
    !localeSyncedAt || new Date(sourceUpdatedAt) > new Date(localeSyncedAt)

  if (!isStale) {
    return null
  }

  return (
    <div
      style={{
        background: 'var(--color-bg-warning-tertiary, #fef3c7)',
        border: '1px solid var(--color-border-warning, #fcd34d)',
        borderRadius: 4,
        color: 'var(--color-text-warning, #78350f)',
        fontSize: 13,
        lineHeight: 1.4,
        marginBottom: '1rem',
        padding: '0.75rem',
      }}
    >
      {t('translate:needsReview', { source: sourceLabel })}
    </div>
  )
}
