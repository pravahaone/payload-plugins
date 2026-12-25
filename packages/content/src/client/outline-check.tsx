'use client'

import { useTranslation, useWatchForm } from '@payloadcms/ui'

import { findOutlineProblems } from '../lib/find-outline-problems'
import type {
  ContentTranslationKeys,
  ContentTranslations,
} from '../translations'

/**
 * Tells an editor which headings of the open page or post break its outline,
 * as it stands in the form. It is a notice: it refuses no save and changes
 * nothing, and it is absent while the outline is right.
 */
export function OutlineCheck() {
  const { t } = useTranslation<ContentTranslations, ContentTranslationKeys>()
  const { getData } = useWatchForm()
  const problems = findOutlineProblems(getData())
  if (problems.length === 0) return null
  return (
    <div style={{ marginBottom: '1rem' }}>
      <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>
        {t('content:outline.heading')}
      </div>
      <ul style={{ margin: 0, paddingInlineStart: '1.25rem' }}>
        {problems.map(({ problem, ...found }, index) => (
          <li key={index}>{t(`content:outline.${problem}`, found)}</li>
        ))}
      </ul>
    </div>
  )
}
