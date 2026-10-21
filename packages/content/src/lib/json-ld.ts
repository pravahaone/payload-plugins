/**
 * schema.org structured data for what the content module publishes, built
 * from plain fields so the caller chooses what leaves a record. Each
 * starts from what the type requires and adds an optional member only
 * where there is a value, so a sparse record gives a small, valid object
 * rather than empty strings.
 */

/** The organization behind the site, on every page. */
export const organizationJsonLd = ({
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
  /** The schema.org type that says what kind of organization it is: `NGO`, `EducationalOrganization`, `Corporation`. */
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

/** Where a page sits in the site: its ancestors, then itself, each named and linked. */
export const breadcrumbJsonLd = (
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

/** A post, as an article: its headline, its page, when, by whom, and the site that publishes it. */
export const articleJsonLd = ({
  authors,
  dateModified,
  datePublished,
  headline,
  image,
  publisher,
  url,
}: {
  authors?: readonly string[]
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
    ? { author: authors.map((name) => ({ '@type': 'Person', name })) }
    : {}),
})

/**
 * Builds a public album's image gallery data: its name, its page, when, and
 * each photo with its alt text as the caption. Only for an album everyone
 * may see, since another album's page is not indexed.
 */
export const imageGalleryJsonLd = ({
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
