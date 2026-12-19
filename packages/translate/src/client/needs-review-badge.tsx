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
import { getSourceLocaleCode } from './get-source-locale-code'

/**
 * Sidebar notice that a translation may be stale: shown when the selected
 * locale's `localeUpdatedAt` predates the source locale's `sourceUpdatedAt`.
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
  const [sourceUpdatedAt, localeUpdatedAt, stored] = useFormFields(
    ([fields]) => [
      fields?.sourceUpdatedAt?.value as string | undefined,
      fields?.localeUpdatedAt?.value as string | undefined,
      fields?.sourceLocale?.value as string | undefined,
    ],
  )
  const sourceLocale = getSourceLocaleCode(localization, stored)
  const sourceLabel = (() => {
    const entry = localization?.locales.find(
      (candidate) => candidate.code === sourceLocale,
    )
    const label = entry?.label
    return typeof label === 'string'
      ? label
      : (sourceLocale ?? 'default-locale')
  })()

  // Nothing to review in the source locale, and nothing to compare before
  // the first save in it.
  if (!locale || locale.code === sourceLocale || !sourceUpdatedAt) {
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
