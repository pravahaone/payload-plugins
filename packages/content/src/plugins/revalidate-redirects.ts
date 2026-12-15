import type {
  CollectionAfterChangeHook,
  CollectionAfterDeleteHook,
  TypeWithID,
} from 'payload'

import { hasSideEffectsDisabled } from '@pravahaone/shared/payload'

import { getContentOptions } from '../options'
import { REDIRECTS_SLUG } from '../redirects/rules'

/**
 * Purges the cached read of the redirect rules, tagged with the
 * collection's slug, after any change to one, unless the write asked not to
 * (`context.disableSideEffects` or `context.disableRevalidate`).
 */
export const revalidateRedirects: CollectionAfterChangeHook<TypeWithID> &
  CollectionAfterDeleteHook<TypeWithID> = ({
  doc,
  req: { context, payload },
}) => {
  const { revalidate } = getContentOptions(payload)
  if (!hasSideEffectsDisabled(context, 'disableRevalidate') && revalidate) {
    payload.logger.info('Revalidating redirects')
    revalidate.tag(REDIRECTS_SLUG)
  }
  return doc
}
