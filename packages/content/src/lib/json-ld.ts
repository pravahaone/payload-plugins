/**
 * Builds the schema.org data of the organization behind the site, for
 * every page. Like every builder here, it takes plain fields and adds an
 * optional member only where there is a value.
 */
export const buildOrganizationJsonLd = ({
  logo,
  name,
  sameAs,
  type = 'Organization',
  url,
}: {
  logo?: null | string
  name: string
  /** Its profiles elsewhere: the footer's social links. */
  sameAs?: readonly string[]
  /** The schema.org type: `NGO`, `EducationalOrganization`, `Corporation`. */
  type?: string
  url: string
}): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': type,
  name,
  url,
  ...(logo ? { logo } : {}),
  ...(sameAs && sameAs.length > 0 ? { sameAs: [...sameAs] } : {}),
})

/** Builds a page's breadcrumb data: its ancestors, then itself, each linked. */
export const buildBreadcrumbJsonLd = (
  items: readonly { name: string; url: string }[],
): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((item, index) => ({
    '@type': 'ListItem',
    item: item.url,
    name: item.name,
    position: index + 1,
  })),
})

/**
 * Builds a post's article data: its headline, its page, when, by whom, and
 * the site that publishes it.
 */
export const buildArticleJsonLd = ({
  authors,
  dateModified,
  datePublished,
  headline,
  image,
  publisher,
  url,
}: {
  /** Each a name, or a name with the absolute URL of the author's page. */
  authors?: readonly ({ name: string; url?: string } | string)[]
  dateModified?: null | string
  datePublished?: null | string
  headline: string
  image?: null | string
  publisher: string
  url: string
}): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'Article',
  headline,
  mainEntityOfPage: url,
  publisher: { '@type': 'Organization', name: publisher },
  ...(image ? { image: [image] } : {}),
  ...(datePublished ? { datePublished } : {}),
  ...(dateModified ? { dateModified } : {}),
  ...(authors && authors.length > 0
    ? {
        author: authors.map((author) =>
          typeof author === 'string'
            ? { '@type': 'Person', name: author }
            : { '@type': 'Person', ...author },
        ),
      }
    : {}),
})

/**
 * Builds a public album's image gallery data: its name, its page, when, and
 * each photo with its alt text as the caption. Only for an album everyone
 * may see, since another album's page is not indexed.
 */
export const buildImageGalleryJsonLd = ({
  datePublished,
  description,
  images,
  name,
  url,
}: {
  datePublished?: null | string
  description?: null | string
  images: readonly { caption?: null | string; url: string }[]
  name: string
  url: string
}): Record<string, unknown> => ({
  '@context': 'https://schema.org',
  '@type': 'ImageGallery',
  name,
  url,
  ...(description ? { description } : {}),
  ...(datePublished ? { datePublished } : {}),
  ...(images.length > 0
    ? {
        image: images.map(({ caption, url: contentUrl }) => ({
          '@type': 'ImageObject',
          contentUrl,
          ...(caption ? { caption } : {}),
        })),
      }
    : {}),
})
