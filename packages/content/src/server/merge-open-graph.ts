import type { Metadata } from 'next'

type MergeOpenGraphArgs = {
  defaultImageUrl?: string
  og?: Metadata['openGraph']
  siteName?: string
}

/**
 * Returns a page's `openGraph` from the site's defaults and the page's own
 * values. No image where there is none to point at, and no `title` or
 * `description`: Next copies the page's own into an empty `openGraph`, so
 * a default here would mislabel every shared page.
 */
export const mergeOpenGraph = ({
  defaultImageUrl,
  og,
  siteName = 'Website',
}: MergeOpenGraphArgs = {}): Metadata['openGraph'] => {
  const images = defaultImageUrl ? [{ url: defaultImageUrl }] : undefined

  const defaultOpenGraph: Metadata['openGraph'] = {
    type: 'website',
    ...(images ? { images } : {}),
    siteName,
  }

  return {
    ...defaultOpenGraph,
    ...og,
    // After the spread, so `images: undefined` (`generateMeta` with no image)
    // keeps the default rather than clearing it.
    images: og?.images ? og.images : defaultOpenGraph.images,
  }
}
