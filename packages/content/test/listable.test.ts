import { describe, expect, it } from 'vitest'

import type { Config } from 'payload'

import {
  addListableFilters,
  getListableEntry,
  getListableRegistrations,
  LISTING_VIEWS,
  getListingVariants,
  registerListable,
  registerListingVariants,
  getOfferedViews,
  type ListableEntry,
} from '../src/blocks/listing/registry'

const build = () => ({}) as Config

const posts: ListableEntry = {
  collection: 'posts',
  fields: { date: 'publishedAt', image: 'meta.image', title: 'title' },
  href: (_locales, slug) => `/posts/${slug}`,
  label: 'content.listing.posts',
}
const biographies: ListableEntry = {
  collection: 'biographies',
  fields: { image: 'picture', summary: 'role', title: 'name' },
  label: 'content.listing.biographies',
}

describe('the listable registry', () => {
  it('keeps registrations in order, one per collection, the later replacing', () => {
    const config = build()
    registerListable(config, [posts, biographies])
    registerListable(config, [{ ...posts, sort: '-publishedAt' }])
    expect(
      getListableRegistrations(config).map((entry) => entry.collection),
    ).toEqual(['posts', 'biographies'])
    expect(getListableEntry(config, 'posts')?.sort).toBe('-publishedAt')
    expect(getListableEntry(config, 'events')).toBeUndefined()
  })

  it('offers a collection only the views its items can feed, and only views with a look', () => {
    const config = build()
    expect(getOfferedViews(config, posts)).toEqual([])
    for (const view of Object.keys(
      LISTING_VIEWS,
    ) as (keyof typeof LISTING_VIEWS)[]) {
      registerListingVariants(config, view, [
        { label: 'Default', name: 'default' },
      ])
    }
    expect(getOfferedViews(config, posts)).toEqual([
      'list',
      'cards',
      'timeline',
      'gallery',
      'carousel',
    ])
    expect(getOfferedViews(config, biographies)).toEqual([
      'list',
      'cards',
      'gallery',
      'carousel',
    ])
  })

  it('replaces a variant registered again by name and keeps the rest', () => {
    const config = build()
    registerListingVariants(config, 'cards', [
      { label: 'Default', name: 'default' },
      { counts: [3, 6], label: 'Feature', name: 'feature' },
    ])
    registerListingVariants(config, 'cards', [
      { counts: [1], label: 'One', name: 'feature' },
    ])
    expect(getListingVariants(config, 'cards')).toEqual([
      { label: 'Default', name: 'default' },
      { counts: [1], label: 'One', name: 'feature' },
    ])
    expect(getListingVariants(config, 'map')).toEqual([])
  })

  it('adds a filter to another module’s entry as a copy, and nothing to a collection nobody registered', () => {
    const config = build()
    registerListable(config, [posts])
    const filter = {
      label: 'Location',
      name: 'location',
      relationTo: 'locations',
      type: 'relationship',
    } as const
    addListableFilters(config, 'posts', [filter])
    addListableFilters(config, 'events', [filter])
    expect(getListableEntry(config, 'posts')?.filters).toEqual([filter])
    expect(posts.filters).toBeUndefined()
    expect(getListableEntry(config, 'events')).toBeUndefined()
  })
})
