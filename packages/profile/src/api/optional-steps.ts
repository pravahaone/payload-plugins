import { fetchJson } from '@pravahaone/shared'

import type { OptionalStepsAnswer } from '../lib/profile-enrichment'

/**
 * Returns the signed-in member's optional steps as the server reads them,
 * with links written for `locale`; null where the server did not answer.
 */
export const fetchOptionalSteps = (
  locale: string,
): Promise<null | OptionalStepsAnswer> =>
  fetchJson(`/users/optional-steps?locale=${encodeURIComponent(locale)}`)
