import { describe, expect, it } from 'vitest'

import type {
  Config,
  GroupField,
  NamedGroupField,
  NumberField,
  RelationshipField,
  TextField,
} from 'payload'

import { findField } from '../src/blocks/listing/config'
import {
  getListingContext,
  buildListingSort,
  toListingItem,
  buildListingWhere,
} from '../src/blocks/listing/items'
import {
  completeListing,
  getFilterGroupName,
  installListing,
  getSelectLabel,
} from '../src/blocks/listing/register'
import {
  registerListable,
  registerListingVariants,
  type ListableEntry,
} from '../src/blocks/listing/registry'
import { validateListingLimit } from '../src/blocks/listing/validate'
import { POST_KINDS } from '../src/collections/posts/kinds'
import { pagesListable, postsListable } from '../src/listable'
import {
  contentOptionsStore,
  resolveContentOptions,
  type ContentOptions,
} from '../src/options'
import { CONTENT_SLUGS } from '../src/slugs'

const build = () => {
  const config = {
    collections: [
      {
        slug: 'pages',
        fields: [],
        labels: { plural: 'Pages', singular: 'Page' },
      },
      {
        slug: 'posts',
        fields: [],
        labels: { plural: 'Posts', singular: 'Post' },
      },
      { slug: 'tags', fields: [] },
    ],
  } as unknown as Config
  return config
}

const posts = postsListable(POST_KINDS, CONTENT_SLUGS)
const pageEntries = pagesListable(CONTENT_SLUGS)
const pages = pageEntries[0]!

describe('the listing block, completed from the registry', () => {
  it('offers the collections the config has, the views each can feed, and the looks of each view', () => {
    const config = build()
    const block = installListing(config)
    registerListable(config, [
      ...pageEntries,
      posts,
      { collection: 'absent', fields: { title: 'title' }, label: 'x' },
    ])
    completeListing(block, config)

    const collection = findField<TextField>(block.fields, 'collection')!
    const field = collection.admin!.components!.Field as {
      clientProps: { options: Record<string, unknown[]> }
    }
    expect(field.clientProps.options['']).toEqual([
      { label: 'Pages', value: 'pages' },
      { label: 'Posts', value: 'posts' },
    ])

    const view = findField<TextField>(block.fields, 'view')!
    const views = (
      view.admin!.components!.Field as {
        clientProps: { options: Record<string, { value: string }[]> }
      }
    ).clientProps.options
    expect(views['collection:posts']!.map(({ value }) => value)).toEqual([
      'list',
      'cards',
      'timeline',
      'gallery',
    ])
    expect(views['children:']).toEqual(views['collection:pages'])
    expect(views['selection:']!.map(({ value }) => value)).toEqual([
      'list',
      'cards',
      'timeline',
      'gallery',
    ])

    const variant = findField<TextField>(block.fields, 'variant')!
    const looks = (
      variant.admin!.components!.Field as {
        clientProps: { options: Record<string, unknown[]> }
      }
    ).clientProps.options
    expect(looks.cards).toEqual([
      { label: { key: 'content:listing.variants.default' }, value: 'default' },
    ])
    expect(looks.map).toEqual([
      { label: { key: 'content:listing.variants.default' }, value: 'default' },
    ])
    expect(looks.carousel).toBeUndefined()

    const selectedDocs = findField<RelationshipField>(
      block.fields,
      'selectedDocs',
    )!
    expect(selectedDocs.relationTo).toEqual(['pages', 'posts'])
  })

  it('makes one filter group per collection with filters, conditioned on the chosen collection', () => {
    const config = build()
    const block = installListing(config)
    registerListable(config, [...pageEntries, posts])
    completeListing(block, config)
    const filters = findField<GroupField>(block.fields, 'filters')!
    const groups = filters.fields as NamedGroupField[]
    expect(groups.map((group) => group.name)).toEqual(['pages', 'posts'])
    // The kind filter comes first; tags after it.
    const tags = groups[1]!.fields[1] as RelationshipField
    expect(tags).toMatchObject({
      name: 'tags',
      hasMany: true,
      relationTo: 'tags',
    })
    const condition = groups[1]!.admin!.condition!
    expect(
      condition({}, {}, { blockData: { collection: 'posts' } } as never),
    ).toBe(true)
    expect(
      condition({}, {}, { blockData: { collection: 'pages' } } as never),
    ).toBe(false)
  })

  it('offers a variant registered later, and a view only once something draws it', () => {
    const config = build()
    const block = installListing(config)
    registerListable(config, [...pageEntries, posts])
    registerListingVariants(config, 'cards', [
      { counts: [3], label: 'Feature', name: 'feature' },
    ])
    registerListingVariants(config, 'carousel', [
      { label: 'Strip', name: 'strip' },
    ])
    completeListing(block, config)
    const variant = findField<TextField>(block.fields, 'variant')!
    const looks = (
      variant.admin!.components!.Field as {
        clientProps: { options: Record<string, { value: string }[]> }
      }
    ).clientProps.options
    expect(looks.cards!.map(({ value }) => value)).toEqual([
      'default',
      'feature',
    ])
    expect(looks.carousel!.map(({ value }) => value)).toEqual(['strip'])
  })

  it('asks no limit of a selection, which shows every document chosen', () => {
    const config = build()
    const block = installListing(config)
    registerListable(config, [...pageEntries, posts])
    registerListingVariants(config, 'cards', [
      { counts: [3], label: 'Feature', name: 'feature' },
    ])
    completeListing(block, config)
    const limit = findField<NumberField>(block.fields, 'limit')!
    const shows = (populateBy: string) =>
      limit.admin!.condition!({}, { populateBy }, {} as never)
    expect(['collection', 'children', 'selection'].map(shows)).toEqual([
      true,
      true,
      false,
    ])
    // A limit stored before, hidden now, never stops a save.
    const req = { payload: { config }, t: (key: string) => key }
    const check = (populateBy: string) =>
      validateListingLimit(6, {
        req,
        siblingData: { populateBy, variant: 'feature', view: 'cards' },
      } as never)
    expect(check('selection')).toBe(true)
    expect(check('collection')).toBe('content:listing.limitNotTaken')
  })

  it('names a filter group and a select label the panel can carry', () => {
    expect(getFilterGroupName('legal-documents')).toBe('legalDocuments')
    expect(getFilterGroupName('posts')).toBe('posts')
    expect(getSelectLabel('Posts', 'posts')).toBe('Posts')
    expect(getSelectLabel({ en: 'Pages', fr: 'Pages' }, 'pages')).toBe('Pages')
    expect(
      getSelectLabel(({ t }) => t('content:places' as never), 'places'),
    ).toEqual({ key: 'content:places' })
    expect(getSelectLabel(undefined, 'places')).toBe('places')
  })
})

describe('what a listing asks the database', () => {
  it('orders by the editor’s word, else by the registration, else by title', () => {
    expect(buildListingSort(posts, 'newest')).toBe('-publishedAt')
    expect(buildListingSort(posts, 'oldest')).toBe('publishedAt')
    expect(buildListingSort(posts, 'title')).toBe('title')
    expect(buildListingSort(posts, 'default')).toBe('-publishedAt')
    // Pages are read in the order editors dragged them into.
    expect(buildListingSort(pages, undefined)).toBe('_order')
    expect(
      buildListingSort(
        { ...posts, fields: { title: 'name' }, sort: undefined },
        'newest',
      ),
    ).toBe('name')
  })

  it('turns the filters and the window into conditions, and nothing into nothing', () => {
    expect(buildListingWhere(posts, {})).toBeUndefined()
    expect(
      buildListingWhere(posts, {
        filters: { posts: { tags: ['a', { id: 'b' }] } },
        window: { from: '2026-01-01T00:00:00.000Z', until: null },
      }),
    ).toEqual({
      and: [
        { tags: { in: ['a', 'b'] } },
        { publishedAt: { greater_than_equal: '2026-01-01T00:00:00.000Z' } },
      ],
    })
    expect(
      buildListingWhere(pages, { filters: { pages: { parent: 'p' } } }),
    ).toEqual({
      and: [{ parent: { in: ['p'] } }],
    })
  })

  it("reaches what is inside the chosen one's children where a filter is nested", () => {
    const places: ListableEntry = {
      collection: 'places',
      fields: { title: 'name' },
      filters: [
        {
          label: 'Inside',
          name: 'parent',
          nested: true,
          relationTo: 'places',
          type: 'relationship',
        },
      ],
      label: 'content.listing.groups.places',
    }
    expect(
      buildListingWhere(places, { filters: { places: { parent: 'c' } } }),
    ).toEqual({
      and: [
        {
          or: [
            { parent: { in: ['c'] } },
            { 'parent.parent': { in: ['c'] } },
            { 'parent.parent.parent': { in: ['c'] } },
          ],
        },
      ],
    })
  })
})

describe('what a listing hands a map', () => {
  const payload = {
    config: {
      custom: { 'pravaha.content.registry': { listable: new Map() } },
      localization: false,
    },
  } as never

  it('gives an item its kind with the icon its registration names', () => {
    const places = {
      collection: 'places',
      fields: { coordinates: 'coordinates', kind: 'kind', title: 'name' },
      kinds: [{ icon: 'house', value: 'house' }],
      label: 'x',
    }
    expect(
      toListingItem(
        payload,
        places,
        {
          coordinates: { latitude: 50.5, longitude: 3.25 },
          id: 1,
          kind: 'house',
          name: 'The Alder house',
        },
        'en',
      ),
    ).toMatchObject({
      coordinates: { latitude: 50.5, longitude: 3.25 },
      kind: { icon: 'house', value: 'house' },
    })
    expect(
      toListingItem(
        payload,
        places,
        { id: 2, kind: 'mill', name: 'A mill' },
        'en',
      )?.kind,
    ).toEqual({ value: 'mill' })
  })

  it('says an item is all-day only where its checkbox is on', () => {
    const fairs = {
      collection: 'fairs',
      fields: {
        schedule: { allDay: 'allDay', end: 'until', start: 'from' },
        title: 'name',
      },
      label: 'x',
    }
    const fair = {
      from: '2027-10-04T00:00:00.000Z',
      id: 1,
      name: 'Book fair',
      until: '2027-10-06T23:59:59.999Z',
    }
    const span = { end: fair.until, start: fair.from }
    const getSchedule = (allDay?: boolean) =>
      toListingItem(payload, fairs, { ...fair, allDay }, 'en')?.schedule
    expect(getSchedule(true)).toEqual({ allDay: true, ...span })
    expect(getSchedule(false)).toEqual(span)
    expect(getSchedule()).toEqual(span)
  })

  it('gives a moment the site’s zone, and a date with a precision none', () => {
    const zoned = {
      config: {
        admin: { timezones: { defaultTimezone: 'America/Chicago' } },
        custom: { 'pravaha.content.registry': { listable: new Map() } },
        localization: false,
      },
    } as never
    const posts = {
      collection: 'posts',
      fields: { date: 'publishedAt', title: 'title' },
      label: 'x',
    }
    expect(
      toListingItem(
        zoned,
        posts,
        { id: 1, publishedAt: '2026-12-13T02:00:00.000Z', title: 'News' },
        'en',
      )?.timezone,
    ).toBe('America/Chicago')
    const lives = {
      collection: 'biographies',
      fields: { date: 'born', dated: 'bornDated', title: 'name' },
      label: 'x',
    }
    const albums = {
      collection: 'albums',
      fields: { date: 'date', title: 'title' },
      label: 'x',
    }
    // A day picked with no time, as Payload keeps it: the day it names.
    expect(
      toListingItem(
        zoned,
        albums,
        { date: '2026-12-31T12:00:00.000Z', id: 3, title: 'New Year' },
        'en',
      )?.timezone,
    ).toBeUndefined()
    expect(
      toListingItem(
        zoned,
        lives,
        {
          born: '1957-03-04T12:00:00.000Z',
          bornDated: { precision: 'year' },
          id: 2,
          name: 'A founder',
        },
        'en',
      )?.timezone,
    ).toBeUndefined()
  })

  it('names where an item is by the first of its paths that says', () => {
    const events = {
      collection: 'events',
      fields: { location: ['venue', 'location.name'], title: 'title' },
      label: 'x',
    }
    const at = (event: Record<string, unknown>) =>
      toListingItem(payload, events, { id: 1, title: 'Fair', ...event }, 'en')
        ?.location
    expect(
      at({ location: { name: 'Community Center' }, venue: 'Side Hall' }),
    ).toBe('Side Hall')
    expect(at({ location: { name: 'Community Center' }, venue: '' })).toBe(
      'Community Center',
    )
  })

  it('hands the map view the base map’s style and the worker, and no other view', () => {
    expect(getListingContext(payload, { view: 'map' }, 'en')).toEqual({
      map: {
        darkStyle: 'https://tiles.openfreemap.org/styles/dark',
        style: 'https://tiles.openfreemap.org/styles/positron',
        workerUrl: '/maplibre/maplibre-gl-worker.mjs',
      },
    })
    expect(getListingContext(payload, { view: 'cards' }, 'en')).toEqual({})
  })

  it('draws the base map an app chooses, with a dark style only where it gives one', () => {
    const chosen = (map: ContentOptions['map']) => {
      const config = {
        custom: { 'pravaha.content.registry': { listable: new Map() } },
        localization: false,
      } as never as Config
      contentOptionsStore.remember(config, resolveContentOptions({ map }))
      return getListingContext(
        { collections: {}, config } as never,
        { view: 'map' },
        'en',
      ).map
    }
    expect(chosen({ style: '/maps/larkmoor.json' })).toEqual({
      style: '/maps/larkmoor.json',
      workerUrl: '/maplibre/maplibre-gl-worker.mjs',
    })
    expect(
      chosen({ darkStyle: '/maps/night.json', style: '/maps/day.json' }),
    ).toMatchObject({ darkStyle: '/maps/night.json', style: '/maps/day.json' })
    expect(chosen({ darkStyle: null })).toEqual({
      style: 'https://tiles.openfreemap.org/styles/positron',
      workerUrl: '/maplibre/maplibre-gl-worker.mjs',
    })
  })
})
