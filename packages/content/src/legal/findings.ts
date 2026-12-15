import type { ContentTranslationKeys } from '../translations'
import type { FeatureGap, LegalDocumentCheck, MovedValue } from './check'

/**
 * A check as the panel shows it, each declared name with its label in the
 * reader's language.
 */
export type LabeledCheck = Omit<LegalDocumentCheck, 'features' | 'moved'> & {
  features: {
    dropped: (FeatureGap & { label: string })[]
    uncovered: (FeatureGap & { label: string })[]
  }
  moved: (MovedValue & { label: string })[]
}

/**
 * The reader's `t`, as the panel's client components and a request's i18n
 * both hold it.
 */
export type LegalT = (
  key: ContentTranslationKeys,
  vars?: Record<string, unknown>,
) => string

/**
 * Returns a feature's label, with the languages it concerns where those
 * are not all the text's languages.
 */
const gapLabel = (
  check: Pick<LabeledCheck, 'locales'>,
  { label, locales }: FeatureGap & { label: string },
): string =>
  locales.length > 0 && locales.length < check.locales.length
    ? `${label} (${locales.join(', ')})`
    : label

/**
 * Returns what a published document states or covers that is no longer
 * so, as sentences in the reader's language: each value a setting now
 * decides otherwise (or that a draft already restates), and each feature
 * switched on and not covered, or covered and switched off.
 */
export const formatStaleFindings = (
  t: LegalT,
  check: LabeledCheck,
): string[] => [
  ...check.moved.map((moved) =>
    moved.now === null
      ? t('content:legal.check.movedGone', moved)
      : t('content:legal.check.moved', moved),
  ),
  ...(check.refreshed ? [t('content:legal.check.refreshed')] : []),
  ...(check.features.uncovered.length > 0
    ? [
        t('content:legal.check.uncovered', {
          features: check.features.uncovered
            .map((gap) => gapLabel(check, gap))
            .join(', '),
        }),
      ]
    : []),
  ...(check.features.dropped.length > 0
    ? [
        t('content:legal.check.dropped', {
          features: check.features.dropped
            .map((gap) => gapLabel(check, gap))
            .join(', '),
        }),
      ]
    : []),
]

/**
 * Returns what keeps a document's next version from being published, as
 * sentences in the reader's language.
 */
export const formatUnfinishedFindings = (
  t: LegalT,
  check: Pick<LabeledCheck, 'locales' | 'unfinished'>,
): string[] => {
  const where =
    check.unfinished.locales.length > 0 &&
    check.unfinished.locales.length < check.locales.length
      ? ` (${check.unfinished.locales.join(', ')})`
      : ''
  return [
    ...(check.unfinished.placeholder
      ? [t('content:legal.check.placeholder', { where })]
      : []),
    ...(check.unfinished.unfilled.length > 0
      ? [
          t('content:legal.check.unfilled', {
            names: check.unfinished.unfilled.join(', '),
            where,
          }),
        ]
      : []),
  ]
}
