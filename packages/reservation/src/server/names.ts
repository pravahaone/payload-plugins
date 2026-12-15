import type { PayloadRequest } from 'payload'

import { createRefusalError } from '@pravahaone/shared/payload'

import { hasNamesOnFile } from '../lib/names'

/**
 * Refuses a member's own stay or registration until both their names are on
 * file.
 */
export const assertNamesOnFile = (req: PayloadRequest): void => {
  if (!hasNamesOnFile(req.user)) {
    throw createRefusalError(
      400,
      'reservation.refusals.namesNeeded',
      'Your first and last names are needed on your account before you book.',
    )
  }
}
