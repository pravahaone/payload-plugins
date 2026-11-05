import type { PayloadRequest } from 'payload'

import { refuse } from '@pravahaone/shared/payload'

import { namesOnFile } from '../lib/names'

/**
 * Refuses a member's own stay or registration until both their names are on
 * file.
 */
export const requireNamesOnFile = (req: PayloadRequest): void => {
  if (!namesOnFile(req.user)) {
    throw refuse(
      400,
      'reservation.refusals.namesNeeded',
      'Your first and last names are needed on your account before you book.',
    )
  }
}
