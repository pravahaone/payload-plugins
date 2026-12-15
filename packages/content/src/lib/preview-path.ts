import type { PayloadRequest } from 'payload'

import { getContentOptions } from '../options'

type Props = {
  /** The collection the document is in, by the slug it answers to. */
  collection: string
  /** The locale being edited, which prefixes the path, if localized. */
  locale?: string
  req: PayloadRequest
} & ({ path: string; slug?: never } | { path?: never; slug: string })

/**
 * Returns the preview route's URL for a document: at its stored path where
 * the collection keeps one, else at the root by its slug, as a page with no
 * parent is; under the locale being edited, where there is one.
 */
export const generatePreviewPath = ({
  collection,
  locale,
  path,
  req,
  slug,
}: Props) => {
  const address = path ?? `/${slug}`
  const encodedParams = new URLSearchParams({
    slug: slug ?? address.split('/').pop() ?? '',
    collection,
    path: locale ? `/${locale}${address}` : address,
    previewSecret: getContentOptions(req.payload.config).preview.secret,
  })

  const url = `/next/preview?${encodedParams.toString()}`

  return url
}
