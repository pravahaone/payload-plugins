import type { GlobalAfterChangeHook } from 'payload'

import { hasSideEffectsDisabled } from '@pravahaone/shared/payload'

import { getGlobalTag } from '../lib/get-global-tag'
import { getContentOptions } from '../options'

/**
 * Purges a global's cached copy in every locale after a save, through the
 * `revalidate` option, unless the write asked not to
 * (`context.disableSideEffects` or `context.disableRevalidate`).
 */
export const revalidateGlobal: GlobalAfterChangeHook = ({
  doc,
  global,
  req: { context, payload },
}) => {
  const { revalidate } = getContentOptions(payload)
  if (!hasSideEffectsDisabled(context, 'disableRevalidate') && revalidate) {
    payload.logger.info(`Revalidating ${global.slug}`)
    revalidate.tag(getGlobalTag(global.slug))
  }
  return doc
}
