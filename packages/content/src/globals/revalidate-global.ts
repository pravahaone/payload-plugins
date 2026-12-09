import type { GlobalAfterChangeHook } from 'payload'

import { sideEffectsDisabled } from '@pravahaone/shared/payload'

import { globalTag } from '../lib/global-tag'
import { contentOptions } from '../options'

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
  const { revalidate } = contentOptions(payload)
  if (!sideEffectsDisabled(context, 'disableRevalidate') && revalidate) {
    payload.logger.info(`Revalidating ${global.slug}`)
    revalidate.tag(globalTag(global.slug))
  }
  return doc
}
