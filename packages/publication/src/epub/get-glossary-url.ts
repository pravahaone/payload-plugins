import type { Payload } from 'payload'

import { getContentSlugMap } from '@pravahaone/payload-content/registration'

/**
 * Returns the full address of a link's glossary entry on the app's glossary
 * page, or undefined where the link is to another document, the entry is not
 * published, or the app's URL is not known.
 */
export const getGlossaryUrl = (
  payload: Payload,
  { relationTo, value }: { relationTo?: string; value?: unknown },
  locale: string,
): string | undefined => {
  const { serverURL } = payload.config
  const path = (value as null | { path?: null | string })?.path
  return serverURL && path && relationTo === getContentSlugMap(payload).glossary
    ? `${serverURL}/${locale}/${path}`
    : undefined
}
