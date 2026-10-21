import type { GlobalAfterChangeHook } from 'payload'

import { globalTag } from '../lib/global-tag'
import { contentOptions } from '../options'

/**
 * A global's cached copy in every language, dropped after a save through
 * the site's purge, unless the write asked not to
 * (`context.disableRevalidate`, as the seed does).
 */
export const revalidateGlobal: GlobalAfterChangeHook = ({
  doc,
  global,
  req: { context, payload },
}) => {
  const { revalidate } = contentOptions(payload)
  if (!context.disableRevalidate && revalidate) {
    payload.logger.info(`Revalidating ${global.slug}`)
    revalidate.tag(globalTag(global.slug))
  }
  return doc
}
