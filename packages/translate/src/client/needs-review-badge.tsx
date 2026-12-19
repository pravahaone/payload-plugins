'use client'

import {
  Banner,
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
 * locale's `localeUpdatedAt` predates the default locale's `sourceUpdatedAt`.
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
  const [sourceUpdatedAt, localeUpdatedAt] = useFormFields(([fields]) => [
    fields?.sourceUpdatedAt?.value as string | undefined,
    fields?.localeUpdatedAt?.value as string | undefined,
  ])

  // Nothing to review in the source locale, and nothing to compare before
  // the first default-locale save.
  if (!locale || locale.code === defaultLocale || !sourceUpdatedAt) {
    return null
  }

  const isStale =
    !localeUpdatedAt || new Date(sourceUpdatedAt) > new Date(localeUpdatedAt)

  if (!isStale) {
    return null
  }

  return (
    <Banner type="warning">
      {t('translate:needsReview', { source: sourceLabel })}
    </Banner>
  )
}
