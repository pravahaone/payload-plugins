import { describe, expect, it } from 'vitest'

import {
  buildArticleJsonLd,
  buildBreadcrumbJsonLd,
  buildOrganizationJsonLd,
} from '../src/lib/json-ld'

describe('buildOrganizationJsonLd', () => {
  it('names the organization, its site, its logo and its profiles', () => {
    expect(
      buildOrganizationJsonLd({
        logo: 'https://example.org/icon.png',
        name: 'Example Organization',
        sameAs: ['https://www.youtube.com/@example'],
        url: 'https://example.org/en',
      }),
    ).toEqual({
      '@context': 'https://schema.org',
      '@type': 'Organization',
      logo: 'https://example.org/icon.png',
      name: 'Example Organization',
      sameAs: ['https://www.youtube.com/@example'],
      url: 'https://example.org/en',
    })
  })

  it('is of the schema.org type the site names', () => {
    expect(
      buildOrganizationJsonLd({
        name: 'Example Organization',
        type: 'NGO',
        url: 'https://example.org/en',
      }),
    ).toMatchObject({ '@type': 'NGO' })
  })

  it('leaves out profiles it does not have', () => {
    expect(
      buildOrganizationJsonLd({
        name: 'Example Organization',
        sameAs: [],
        url: 'https://example.org/en',
      }),
    ).not.toHaveProperty('sameAs')
  })
})

describe('buildBreadcrumbJsonLd', () => {
  it('numbers the trail from one, top first', () => {
    const data = buildBreadcrumbJsonLd([
      { name: 'About', url: 'https://example.org/en/about' },
      { name: 'Team', url: 'https://example.org/en/about/team' },
    ])
    expect(data.itemListElement).toEqual([
      {
        '@type': 'ListItem',
        item: 'https://example.org/en/about',
        name: 'About',
        position: 1,
      },
      {
        '@type': 'ListItem',
        item: 'https://example.org/en/about/team',
        name: 'Team',
        position: 2,
      },
    ])
  })
})

describe('buildArticleJsonLd', () => {
  it('gives the headline, dates, authors, image and publisher', () => {
    const data = buildArticleJsonLd({
      authors: ['A. Writer'],
      dateModified: '2026-02-02T00:00:00.000Z',
      datePublished: '2026-02-01T00:00:00.000Z',
      headline: 'Spring fair',
      image: 'https://example.org/media/hero.jpg',
      publisher: 'Example Organization',
      url: 'https://example.org/en/posts/spring-fair',
    })
    expect(data).toMatchObject({
      '@type': 'Article',
      author: [{ '@type': 'Person', name: 'A. Writer' }],
      datePublished: '2026-02-01T00:00:00.000Z',
      headline: 'Spring fair',
      image: ['https://example.org/media/hero.jpg'],
      mainEntityOfPage: 'https://example.org/en/posts/spring-fair',
      publisher: { '@type': 'Organization', name: 'Example Organization' },
    })
  })

  it('names an author’s page, where the author has one', () => {
    const data = buildArticleJsonLd({
      authors: [
        { name: 'Ana Ortiz', url: 'https://example.org/en/people/ana-ortiz' },
        { name: 'Guest Writer' },
      ],
      headline: 'Spring fair',
      publisher: 'Example Organization',
      url: 'https://example.org/en/posts/spring-fair',
    })
    expect(data.author).toEqual([
      {
        '@type': 'Person',
        name: 'Ana Ortiz',
        url: 'https://example.org/en/people/ana-ortiz',
      },
      { '@type': 'Person', name: 'Guest Writer' },
    ])
  })

  it('has no empty members for what a post lacks', () => {
    const data = buildArticleJsonLd({
      headline: 'Notice',
      publisher: 'Example Organization',
      url: 'https://example.org/en/posts/notice',
    })
    for (const key of ['author', 'dateModified', 'datePublished', 'image'])
      expect(data).not.toHaveProperty(key)
  })
})
