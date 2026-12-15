import type { Payload } from 'payload'

import type { LegalDocumentCheck } from './check'
import type { LabeledCheck } from './findings'
import { getPolicyLabel } from './policy'

/** Returns each check with its names labeled in the reader's language. */
export const labelChecks = (
  payload: Payload,
  i18n: Parameters<typeof getPolicyLabel>[3],
  checks: readonly LegalDocumentCheck[],
): LabeledCheck[] =>
  checks.map((check) => {
    const feature = <T extends { name: string }>(gap: T) => ({
      ...gap,
      label: getPolicyLabel(payload, 'features', gap.name, i18n),
    })
    return {
      ...check,
      features: {
        dropped: check.features.dropped.map(feature),
        uncovered: check.features.uncovered.map(feature),
      },
      moved: check.moved.map((moved) => ({
        ...moved,
        label: getPolicyLabel(payload, 'values', moved.name, i18n),
      })),
    }
  })
